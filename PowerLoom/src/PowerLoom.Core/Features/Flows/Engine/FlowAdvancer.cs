using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Flows.WorkerHandOffs;
using PowerLoom.Features.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;
using Wolverine;

namespace PowerLoom.Features.Flows.Engine;

// The flow engine (PowerLoom Flow phase 2). One advance of a running execution: every start node (a node nothing leads
// into) without a task gets its task, pinned to the node's agent. It creates no other task: a node's agent hands off to the
// nodes it calls itself (a required call is one it must make, an optional one it may), and that hand-off creates the called
// node's task, or joins it when another predecessor made it first, so a node waits for all its predecessors (packages/agents
// commitCreatedTasks, user decision 2026-11-08). The advance then dispatches the agents of the execution's open tasks, since
// a task whose dependencies just closed is startable, and settles the execution: cancelled when a node's task was cancelled
// (or dismissed, deleted), done when every node's task is Done and nothing created inside the execution is still open.
// Advancing is idempotent: one advance at a time per execution (an advisory lock), and a node's task is found by its key
// before it is created (the unique index (pbi_id, data->>'key') is the backstop on a PBI). A blocked task doesn't fail the
// execution: the person Re-runs it as today and the execution goes on (assumption); that includes a task blocked for a
// required hand-off its run never made. Each task carries the run config the flow sets for its node (FlowRunConfig).
// A flow runs a task, never a PBI (plan AB): the target task is the first start node's task from the start (FlowExecutions
// claims it with the node's key); the other start nodes get their own tasks with a hand-off from the target carrying its
// description. An execution from before that, with a PBI as its target, makes all its start tasks here and finishes as it was.
public sealed class FlowAdvancer(PowerLoomDbContext db, IMessageBus bus, FlowTickLog tickLog, ILogger<FlowAdvancer> logger)
{
    public const string Actor = "flow";

    private const string Continue = "continue";
    private const string Paragraphs = "\n\n";

    private static readonly ItemStatus[] Failing = [ItemStatus.Cancelled, ItemStatus.Dismissed, ItemStatus.Deleted];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly KebabCaseNameTranslator Labels = new();

    // After a task of an execution changed (a run ended, a person closed it): the hooks must not fail the change they
    // follow, so a failure is logged and the ticker's advance tries again.
    public async Task AdvanceForTaskAsync(LocalItem task, CancellationToken cancellation)
    {
        var executionId = task.FlowExecutionId;

        if (executionId is null)
            return;

        try
        {
            await AdvanceAsync(executionId, cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogError(error, "flow {Execution}: advancing after {Task} failed; the next tick tries again", executionId, task.Id);
        }
    }

    // The hooks dispatch every time. A tick (fromTick) dispatches only when the advance created tasks, an agent's task waits for a dispatch, or an
    // item of the execution changed since the last advance (FlowTickLog), and an agent once a minute however many executions ask for it.
    public async Task<FlowAdvanceResult> AdvanceAsync(string executionId, CancellationToken cancellation, bool fromTick = false)
    {
        var beganAt = tickLog.Now;
        List<LocalItem> created;
        List<string> toDispatch;
        FlowExecution? execution;
        int? pbiId;

        await using (var transaction = await db.Database.BeginTransactionAsync(cancellation))
        {
            await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtext({executionId}))", cancellation);
            execution = await db.FlowExecutions.SingleOrDefaultAsync(row => row.Id == executionId, cancellation);

            if (execution is null || execution.Status != FlowStatuses.Running)
            {
                tickLog.Forget(executionId);

                var completed = execution?.Status == FlowStatuses.Done ? await CompleteLateAsync(execution, cancellation) : null;

                await transaction.CommitAsync(cancellation);

                if (completed is not null)
                    await PbiChanges.PublishAsync(db, bus, completed, Actor, cancellation);

                return new FlowAdvanceResult(executionId, execution?.Status, [], execution);
            }

            var graph = FlowGraph.Of(FlowJson.Parse(execution.Definition));
            var flowName = await db.Flows.AsNoTracking().Where(flow => flow.Id == execution.FlowId).Select(flow => flow.Name).SingleOrDefaultAsync(cancellation) ?? execution.FlowId;
            var tasks = await FlowExecutionTasks.LoadAsync(db, execution, graph, cancellation);

            pbiId = await TargetPbiIdAsync(db, execution, cancellation);

            var carry = await TargetCarryAsync(db, execution, cancellation);
            var triggerText = execution.ItemId is null && graph.StartNodes.Any(node => tasks.Of(node.Id) is null) ? await FlowTriggerText.ReadAsync(db, execution, cancellation) : null;

            created = await CreateStartTasksAsync(execution, pbiId, carry, graph, flowName, triggerText, tasks, cancellation);
            toDispatch = IsDispatchDue(executionId, fromTick, tasks, created) ? AgentsToDispatch(tasks, created).ToList() : [];
            Settle(execution, graph, tasks, created);
            await db.SaveChangesAsync(cancellation);

            if (execution.Status != FlowStatuses.Running)
                await HandOffStarts.DismissHeldAsync(db, execution.Id, Actor, cancellation);

            if (execution.Status == FlowStatuses.Done)
                await FlowCompletion.ApplyAsync(db, execution, pbiId, cancellation);

            await transaction.CommitAsync(cancellation);
        }

        await DispatchAsync(toDispatch, fromTick);

        if (created.Count > 0 || execution.Status != FlowStatuses.Running)
            await PbiChanges.PublishAsync(db, bus, pbiId, Actor, cancellation);

        RememberAdvance(execution, beganAt);
        LogAdvance(execution, created);

        return new FlowAdvanceResult(executionId, execution.Status, created.Select(task => task.Id).ToList(), execution);
    }

    private bool IsDispatchDue(string executionId, bool fromTick, FlowExecutionTasks tasks, List<LocalItem> created)
    {
        return !fromTick || created.Count > 0 || tasks.All.Any(FlowExecutionTasks.WaitsForDispatch) || tickLog.IsDue(executionId, tasks.All.Max(task => (DateTime?)task.UpdatedAt));
    }

    private async Task DispatchAsync(List<string> agents, bool fromTick)
    {
        var dispatched = fromTick ? agents.Where(tickLog.TryDispatch).ToList() : agents;

        foreach (var agent in dispatched)
            await bus.PublishAsync(new DispatchAgent(agent));
    }

    // Marked only after everything the advance publishes went out: a failed one stays due on the next tick.
    private void RememberAdvance(FlowExecution execution, DateTime beganAt)
    {
        if (execution.Status == FlowStatuses.Running)
        {
            tickLog.Advanced(execution.Id, beganAt);

            return;
        }

        tickLog.Forget(execution.Id);
    }

    private void LogAdvance(FlowExecution execution, List<LocalItem> created)
    {
        var level = created.Count == 0 && execution.Status == FlowStatuses.Running ? LogLevel.Debug : LogLevel.Information;

        logger.Log(level, "flow {Execution}: {Status}, created {Created}", execution.Id, execution.Status, created.Count == 0 ? "nothing" : string.Join(", ", created.Select(task => task.Id)));
    }

    // The PBI of a done execution this call completed (its last open item closed after it ended), otherwise null.
    private async Task<int?> CompleteLateAsync(FlowExecution execution, CancellationToken cancellation)
    {
        var pbiId = await TargetPbiIdAsync(db, execution, cancellation);

        return await FlowCompletion.ApplyLateAsync(db, execution, pbiId, cancellation) ? pbiId : null;
    }

    // The PBI the execution's tasks belong to: the target PBI, or the target task's (a task without one gives none).
    public static async Task<int?> TargetPbiIdAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        if (execution.PbiId is not null || execution.ItemId is null)
            return execution.PbiId;

        return await db.LocalItems.AsNoTracking().Where(item => item.Id == execution.ItemId).Select(item => item.PbiId).SingleOrDefaultAsync(cancellation);
    }

    // A task without a PBI is read by its agents through its own data.repos, so the tasks of the later nodes carry the
    // repos of the target task; a PBI execution takes its repos from the PBI. They carry the target's chosen model too.
    private static async Task<TargetCarry> TargetCarryAsync(PowerLoomDbContext db, FlowExecution execution, CancellationToken cancellation)
    {
        if (execution.ItemId is null)
            return new TargetCarry([], null);

        var data = await db.LocalItems.AsNoTracking().Where(item => item.Id == execution.ItemId).Select(item => item.Data).SingleOrDefaultAsync(cancellation);

        return new TargetCarry(ItemData.StringsOf(data, FlowTaskData.Repos), RunModels.StoredIn(data));
    }

    private async Task<List<LocalItem>> CreateStartTasksAsync(FlowExecution execution, int? pbiId, TargetCarry carry, FlowGraph graph, string flowName, string? triggerText, FlowExecutionTasks tasks, CancellationToken cancellation)
    {
        var created = new List<LocalItem>();

        foreach (var node in graph.StartNodes.Where(node => tasks.Of(node.Id) is null))
            created.Add(await CreateTaskAsync(execution, pbiId, carry, graph, node, flowName, triggerText, cancellation));

        return created;
    }

    private async Task<LocalItem> CreateTaskAsync(FlowExecution execution, int? pbiId, TargetCarry carry, FlowGraph graph, FlowNodeInput node, string flowName, string? triggerText, CancellationToken cancellation)
    {
        var title = FlowTaskData.TitleOf(node, flowName, FlowTaskData.TargetOf(execution, pbiId), pbiId);
        var prefix = FlowTaskData.PrefixOf(node.Kind!);
        var runConfig = FlowRunConfig.Of(graph, node);
        var task = new LocalItem
        {
            Id = pbiId is null ? await ItemIds.NextGlobalAsync(db, prefix, cancellation) : await ItemIds.NextAsync(db, prefix, pbiId.Value, cancellation),
            Kind = node.Kind!,
            PbiId = pbiId,
            FlowExecutionId = execution.Id,
            ParentId = execution.TargetKind == FlowTargetKinds.Task ? execution.ItemId : null,
            Vault = execution.Vault,
            Title = title,
            Status = ItemStatus.Open,
            Assignee = AgentStages.AssigneeOf(node.Agent!),
            Body = BodyOf(execution, pbiId, flowName, title, triggerText),
            Data = FlowTaskData.Serialize(execution, node, runConfig, [], carry.Repos, graph.StartRoundOf(node.Id), carry.RunModel),
            HeldBy = "[]",
        };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync(cancellation);

        if (execution.ItemId is not null)
            await InsertTargetHandoffAsync(flowName, task, title, execution.ItemId, cancellation);

        return task;
    }

    private static string BodyOf(FlowExecution execution, int? pbiId, string flowName, string title, string? triggerText)
    {
        var step = FlowTaskData.StepText(title, flowName, execution.Id, FlowTaskData.TargetOf(execution, pbiId));

        return triggerText is null ? step : $"{step}{Paragraphs}{triggerText}";
    }

    // The agents with an open task of the execution: the dispatcher starts the ones whose dependencies are Done (a hand-off
    // made while its sender still ran waits for the sender), so a task that just closed doesn't leave the next one to a tick.
    private static IEnumerable<string> AgentsToDispatch(FlowExecutionTasks tasks, List<LocalItem> created)
    {
        return tasks.All.Concat(created).Where(task => task.Status == ItemStatus.Open).Select(task => AgentStages.AgentIdOf(task.Assignee)).OfType<string>().Distinct();
    }

    // The target task is the sender; it has no run of its own to hand off yet, so its description travels in the body.
    private async Task InsertTargetHandoffAsync(string flowName, LocalItem task, string title, string targetId, CancellationToken cancellation)
    {
        var target = await db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == targetId, cancellation);
        var lines = new[] { $"{flowName} → {title}: continue with the task {target.Title}", target.Body };
        var agent = AgentStages.AgentIdOf(target.Assignee) ?? target.Assignee;

        await InsertHandoffRowAsync(target.Id, agent, null, task.Id, string.Join(Paragraphs, lines.Where(line => !string.IsNullOrWhiteSpace(line))), RefsOf(target.Id), cancellation);
    }

    private static string RefsOf(string itemId)
    {
        return JsonSerializer.Serialize(new { results = Array.Empty<string>(), items = new[] { itemId }, notes = Array.Empty<string>() }, Json);
    }

    private Task InsertHandoffRowAsync(string fromTaskId, string fromAgent, long? fromRunId, string toTaskId, string body, string refs, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlAsync($"insert into handoff (from_task_id, from_agent, from_run_id, to_kind, to_item_id, intent, gate, body, refs, status) values ({fromTaskId}, {fromAgent}, {fromRunId}, 'agent', {toTaskId}, {Continue}, 'none', {body}, {refs}::jsonb, 'open')", cancellation);
    }

    // Cancelled on the first step's task a person cancelled, dismissed or deleted (user decision 2026-11-17, KI-013: a person's
    // choice is not a failure); done once every step that can have a task has one
    // in Done and nothing created inside the execution is open. A node the engine never creates (optional-only) counts
    // as skipped unless an agent created its task; what agents created inside the execution must close, in any way,
    // before the execution is done (assumption). A worker of an orchestrated flow is no step (FlowGraph.StepNodes): only the
    // entry decides, so a worker never called, or a worker's task a person cancelled, neither holds nor cancels the execution.
    private void Settle(FlowExecution execution, FlowGraph graph, FlowExecutionTasks tasks, List<LocalItem> created)
    {
        var failed = graph.StepNodes.Select(node => tasks.Of(node.Id)).FirstOrDefault(task => task is not null && tasks.IsEngineTask(task) && Failing.Contains(task.Status));

        if (failed is not null)
        {
            Finish(execution, FlowStatuses.Cancelled, $"Step \"{failed.Title}\" ({failed.Id}) was {Labels.TranslateMemberName(failed.Status.ToString())}.");

            return;
        }

        if (created.Count > 0)
            return;

        var nodesDone = graph.StepNodes.All(node => graph.IsOptionalOnly(node.Id) || tasks.Of(node.Id)?.Status == ItemStatus.Done);
        var nothingOpen = tasks.All.Where(task => !IsLeftToPerson(graph, task)).All(task => FlowExecutionTasks.IsClosed(task.Status));

        if (nodesDone && nothingOpen)
            Finish(execution, FlowStatuses.Done, null);
    }

    // An Auto orchestrated execution is done once its entry's task is Done and none of its agent tasks is open (user decision 2026-11-26):
    // its Coordinator resolved what an agent can, and what is still open for a person (a credential, review and push) waits on no agent
    // task of it any more. It stays open for the person and the entry's result names it. A fact proposal is vault upkeep, so it never
    // keeps any execution running (user, 2026-12-07).
    private static bool IsLeftToPerson(FlowGraph graph, LocalItem task)
    {
        return task.Assignee == HumanTasks.Assignee && (IsAutoOrchestrated(graph) || IsFactProposal(task));
    }

    private static bool IsAutoOrchestrated(FlowGraph graph)
    {
        return graph.Kind == FlowKinds.Orchestrated && graph.Approval == RunConfigs.Auto;
    }

    private static bool IsFactProposal(LocalItem task)
    {
        return task.Kind == ItemKinds.Question && ItemData.Has(task.Data, ItemData.FactProposalKey);
    }

    private void Finish(FlowExecution execution, string status, string? error)
    {
        FlowExecutionHistory.Add(db, execution.Id, execution.Status, status, Actor);

        execution.Status = status;
        execution.Error = error;
        execution.FinishedAt = DateTime.UtcNow;
    }
}
