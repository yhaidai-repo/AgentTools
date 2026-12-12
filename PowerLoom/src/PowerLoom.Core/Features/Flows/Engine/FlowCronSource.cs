using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Engine;

// The running executions that need an advance, read fresh on every tick: the hooks (a run's callback, a person's close) advance at once;
// the tick picks up what they missed. One that nothing touched is left out (FlowTickLog): an execution waiting for days costs no
// advance. Due are the ones whose items changed since their last advance, that this process never advanced or didn't for FlowTickLog.ForcedAfter,
// that have a start node without a task, and that have an agent's task waiting for a dispatch (no runner slot was free, a retry is due).
public sealed class FlowCronSource(IServiceScopeFactory scopes, FlowTickLog tickLog) : ICronSource
{
    public const string Cron = "* * * * *";

    private static readonly string AgentAssignee = AgentStages.AssigneeOf(string.Empty);

    public async Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var running = await RunningAsync(db, cancellation);
        var quiet = running.Where(execution => !execution.HasTaskWaitingForDispatch && !tickLog.IsDue(execution.Id, execution.LastItemChange)).ToList();
        var lackingStartTask = await LackingStartTaskAsync(db, quiet, cancellation);
        var quietIds = quiet.Select(execution => execution.Id).ToHashSet();

        return running.Where(execution => !quietIds.Contains(execution.Id) || lackingStartTask.Contains(execution.Id)).Select(EntryOf).ToList();
    }

    private static CronEntry EntryOf(RunningFlowExecution execution) => new($"flow:{execution.Id}", Cron, new AdvanceFlowExecution(execution.Id));

    // One query for all of them: the latest change of each one's items, and whether one of them waits for a dispatch, are subqueries of its row.
    private static Task<List<RunningFlowExecution>> RunningAsync(PowerLoomDbContext db, CancellationToken cancellation)
    {
        return db.FlowExecutions.AsNoTracking()
            .Where(execution => execution.Status == FlowStatuses.Running)
            .OrderBy(execution => execution.Id)
            .Select(execution => new RunningFlowExecution(
                execution.Id,
                execution.Definition,
                db.LocalItems.Where(item => item.FlowExecutionId == execution.Id && item.Kind != ItemKinds.Finding).Max(item => (DateTime?)item.UpdatedAt),
                db.LocalItems.Any(item => item.FlowExecutionId == execution.Id && item.Kind != ItemKinds.Finding && item.Status == ItemStatus.Open && item.HeldBy == FlowExecutionTasks.NoHolds && item.Assignee.StartsWith(AgentAssignee))))
            .ToListAsync(cancellation);
    }

    // A start node's task carries the node's key (FlowTaskData.KeyOf); a deleted task still stands for its node, as in FlowExecutionTasks.
    private static async Task<HashSet<string>> LackingStartTaskAsync(PowerLoomDbContext db, List<RunningFlowExecution> executions, CancellationToken cancellation)
    {
        if (executions.Count == 0)
            return [];

        var wanted = executions.ToDictionary(execution => execution.Id, StartKeysOf);
        var executionIds = executions.Select(execution => execution.Id).ToArray();
        var keys = wanted.Values.SelectMany(startKeys => startKeys ?? []).ToArray();
        var existing = (await db.Database.SqlQuery<string>($"select data->>'key' as \"Value\" from local_item where flow_execution_id = any({executionIds}) and data->>'key' = any({keys})").ToListAsync(cancellation)).ToHashSet();

        return wanted.Where(execution => execution.Value is null || execution.Value.Any(key => !existing.Contains(key))).Select(execution => execution.Key).ToHashSet();
    }

    // Null for a definition that can't be read: that execution is advanced, as before, and its advance reports the problem; it must not stop the others' ticks.
    private static List<string>? StartKeysOf(RunningFlowExecution execution)
    {
        try
        {
            return FlowGraph.Of(FlowJson.Parse(execution.Definition)).StartNodes.Select(node => FlowTaskData.KeyOf(execution.Id, node.Id)).ToList();
        }
        catch (Exception)
        {
            return null;
        }
    }
}
