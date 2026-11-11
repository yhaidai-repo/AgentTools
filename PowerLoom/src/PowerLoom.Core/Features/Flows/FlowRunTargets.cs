using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Reviews;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Flows;

// What a flow is run for. A PBI needs Azure DevOps active on the vault (a PBI is an ADO work item). A task goes
// directly to the flow's first agent and becomes that node's task, so it must be open, assigned to an agent and in no
// execution yet; a new task is made for the run and goes the same way (user, 2026-11-06).
public sealed class FlowRunTargets(PowerLoomDbContext db, TaskCreation taskCreation)
{
    private static readonly KebabCaseNameTranslator Labels = new();
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Problem?> ProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, CancellationToken cancellation)
    {
        if (triggered is { IsPullRequest: true })
            return FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(null, graph, cancellation);

        return target.Kind switch
        {
            FlowTargetKinds.Pbi => await PbiProblemAsync(vault, target, cancellation),
            FlowTargetKinds.Task => await TaskProblemAsync(vault, target, graph, cancellation),
            FlowTargetKinds.NewTask => await NewTaskProblemAsync(vault, target, graph, cancellation),
            _ => Problem.Invalid($"Target kind \"{target.Kind}\" isn't \"{FlowTargetKinds.Pbi}\", \"{FlowTargetKinds.Task}\" or \"{FlowTargetKinds.NewTask}\"."),
        };
    }

    // Approval belongs to the flow (user decision 2026-11-09, replacing the one that moved it to the task): every execution of
    // it, run by hand or by a trigger, uses the flow's mode, ask when it holds anything else.
    public static string ApprovalOf(Flow flow) => RunConfigs.IsApproval(flow.Approval) ? flow.Approval : RunConfigs.Ask;

    public async Task<Outcome<string>> CreateTaskAsync(string vault, FlowTargetInput target, FlowNodeInput node, TriggeredRun? triggered, CancellationToken cancellation)
    {
        if (triggered is { IsPullRequest: true, Payload.PrId: { } prId })
            return await ReviewQueueing.CreateForFlowAsync(db, prId, triggered.Trigger == FlowTriggers.PrNewComment ? triggered.Payload.Threads ?? [] : null, cancellation);

        var newTask = new NewTask(vault, node.Kind!, target.Title ?? "", target.Description ?? "", target.AcceptanceCriteria ?? "", target.PbiId, target.Repos ?? [], RunConfig: new RunConfig(target.Approval ?? RunConfigs.Ask));
        var created = await taskCreation.CreateAsync(newTask, cancellation);

        return created.Ok ? Outcome<string>.Success(created.Value.Id) : Outcome<string>.Failure(created.Problem);
    }

    // One conditional update, as TaskClaims.ClaimAsync hands a task out: only an open agent task that is in no execution
    // is taken. The flow decides the agent, the kind and the run config; the task keeps the rest of its data.
    public async Task<Problem?> ClaimAsync(FlowExecution execution, FlowGraph graph, FlowNodeInput node, string taskId, CancellationToken cancellation)
    {
        var assignee = AgentStages.AssigneeOf(node.Agent!);
        var markers = FlowTaskData.MarkersJson(execution, node, FlowRunConfig.Of(graph, node), graph.StartRoundOf(node.Id));
        var now = DateTime.UtcNow;
        var claimed = await db.Database.ExecuteSqlAsync($"""
            update local_item
            set assignee = {assignee}, kind = {node.Kind}, data = coalesce(data, jsonb_build_object()) || {markers}::jsonb, updated_at = {now}
            where id = {taskId} and status = 'open' and assignee like 'agent:%' and coalesce(data->>'flowExecutionId', '') = ''
            """, cancellation);

        if (claimed != 1)
            return await ClaimProblemAsync(taskId, cancellation);

        await ReloadIfTrackedAsync(taskId, cancellation);

        return null;
    }

    // A start over's copy of a task target is checked as a run's other targets are, except that it is made the way the engine
    // makes a node's task: the user task types and their one-per-PBI rule don't apply, so a flow whose first node is `design` starts.
    public async Task<Problem?> CopyProblemAsync(string vault, TaskCopy copy, FlowGraph graph, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(vault, cancellation))
            return Problem.NotFound($"{vault} isn't an active vault.");

        return FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(copy.PbiId, graph, cancellation);
    }

    // Open, for any agent: the run claims it for the first node (ClaimAsync sets the agent, the kind's markers and the run config).
    public async Task<string> CopyTaskAsync(string vault, TaskCopy copy, FlowNodeInput node, string startedOverFrom, CancellationToken cancellation)
    {
        var prefix = FlowTaskData.PrefixOf(node.Kind!);
        var data = new Dictionary<string, object?> { [ItemData.Goal] = copy.AcceptanceCriteria, [ItemData.DoneWhen] = copy.AcceptanceCriteria, [ItemData.CreatedBy] = "user", [FlowTaskData.Repos] = copy.Repos, [FlowTaskData.StartedOverFrom] = startedOverFrom };
        var task = new LocalItem
        {
            Id = copy.PbiId is null ? await ItemIds.NextGlobalAsync(db, prefix, cancellation) : await ItemIds.NextAsync(db, prefix, copy.PbiId.Value, cancellation),
            Kind = node.Kind!,
            PbiId = copy.PbiId,
            Vault = vault,
            Title = copy.Title,
            Status = ItemStatus.Open,
            Assignee = AgentStages.AnyAgent,
            Body = copy.Description,
            Data = JsonSerializer.Serialize(data, Json),
            HeldBy = "[]",
        };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync(cancellation);

        return task.Id;
    }

    // A task created in this request is tracked with the data it had before the update; the engine must read the markers.
    private async Task ReloadIfTrackedAsync(string taskId, CancellationToken cancellation)
    {
        var tracked = db.ChangeTracker.Entries<LocalItem>().SingleOrDefault(entry => entry.Entity.Id == taskId);

        if (tracked is not null)
            await tracked.ReloadAsync(cancellation);
    }

    private async Task<Problem?> PbiProblemAsync(string vault, FlowTargetInput target, CancellationToken cancellation)
    {
        if (target.PbiId is not { } pbiId)
            return Problem.Invalid("A PBI target needs pbiId.");

        if (!await db.WorkItems.AnyAsync(pbi => pbi.AdoId == pbiId && pbi.Vault == vault, cancellation))
            return Problem.NotFound($"PBI {pbiId} isn't in vault {vault}.");

        return await VaultAdo.IsActiveAsync(db, vault, cancellation) ? null : Problem.Conflict($"A PBI is an Azure DevOps work item, and Azure DevOps isn't enabled and configured in vault {vault}.");
    }

    // The target task must be in the flow's vault and not deleted; its PBI (if any) is what its flow tasks belong to.
    private async Task<Problem?> TaskProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(target.ItemId))
            return Problem.Invalid("A task target needs itemId.");

        var task = await db.LocalItems.AsNoTracking().Where(item => item.Id == target.ItemId && item.Vault == vault && item.Status != ItemStatus.Deleted).Select(item => new { item.PbiId }).SingleOrDefaultAsync(cancellation);

        if (task is null)
            return Problem.NotFound($"Task {target.ItemId} isn't in vault {vault}.");

        return FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(task.PbiId, graph, cancellation);
    }

    // A new task has a PBI only when the run names one; that PBI is checked as a PBI target is.
    private async Task<Problem?> NewTaskProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, CancellationToken cancellation)
    {
        var fields = TaskCreation.LengthProblem("Title", target.Title ?? "", TaskCreation.TitleMax)
            ?? TaskCreation.LengthProblem("Description", target.Description ?? "", TaskCreation.TextMax)
            ?? TaskCreation.LengthProblem("Acceptance criteria", target.AcceptanceCriteria ?? "", TaskCreation.TextMax);

        return fields ?? FirstAgentProblem(graph) ?? await NamedPbiProblemAsync(vault, target, cancellation) ?? await MissingPbiProblemAsync(target.PbiId, graph, cancellation);
    }

    private async Task<Problem?> NamedPbiProblemAsync(string vault, FlowTargetInput target, CancellationToken cancellation)
    {
        return target.PbiId is null ? null : await PbiProblemAsync(vault, target, cancellation);
    }

    private static Problem? FirstAgentProblem(FlowGraph graph)
    {
        return graph.StartNodes.Count == 0 ? Problem.Invalid("The flow has no first agent to give a task to (no node starts with the execution).") : null;
    }

    // The engine creates its tasks without TaskCreation, so its check that a kind needs a PBI is made here, once per node.
    private async Task<Problem?> MissingPbiProblemAsync(int? pbiId, FlowGraph graph, CancellationToken cancellation)
    {
        if (pbiId is not null)
            return null;

        foreach (var node in graph.AgentNodes)
        {
            var problem = await taskCreation.MissingPbiProblemAsync(node.Kind!, null, cancellation);

            if (problem is not null)
                return Problem.Invalid($"Node \"{node.Id}\": {problem.Detail}");
        }

        return null;
    }

    private async Task<Problem> ClaimProblemAsync(string taskId, CancellationToken cancellation)
    {
        var task = await db.LocalItems.AsNoTracking().SingleOrDefaultAsync(item => item.Id == taskId, cancellation);

        if (task is null)
            return Problem.NotFound($"Task {taskId} doesn't exist any more.");

        if (task.Status != ItemStatus.Open)
            return Problem.Conflict($"Task {taskId} isn't open (it is {Labels.TranslateMemberName(task.Status.ToString())}); only an open task can start a flow.");

        if (!AgentStages.IsAgentTask(task.Assignee))
            return Problem.Conflict($"Task {taskId} is assigned to {task.Assignee}, not to an agent; only an agent's task can start a flow.");

        var execution = FlowTaskData.ExecutionIdOf(task.Data);

        return execution is null ? Problem.Conflict($"Task {taskId} changed while the flow started.") : Problem.Conflict($"Task {taskId} is already in flow execution {execution}.");
    }
}
