using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Reviews;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Drafts;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Flows;

// What a flow is run for: a task, never a PBI (plan AB). A task goes directly to the flow's first agent and becomes that
// node's task, so it must be open, assigned to an agent and in no execution yet; a new task is made for the run and goes the
// same way (user, 2026-11-06). A sync event on a PBI (New PBI, New bug) makes that first task itself, on the PBI: the PBI is
// PowerLoom's own work item, so nothing here asks for Azure DevOps. A new draft makes a docs task for that draft (no PBI), a mail its own task.
public sealed class FlowRunTargets(PowerLoomDbContext db, TaskCreation taskCreation, MailTaskAttachments mailFiles)
{
    private static readonly KebabCaseNameTranslator Labels = new();
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<Problem?> ProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, TriggeredRun? triggered, CancellationToken cancellation)
    {
        if (triggered is { IsPullRequest: true } or { IsMail: true } or { IsDraft: true })
            return FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(null, graph, cancellation);

        if (triggered is not null)
            return await PbiProblemAsync(vault, target, cancellation) ?? FirstAgentProblem(graph);

        return target.Kind switch
        {
            FlowTargetKinds.Task => await TaskProblemAsync(vault, target, graph, cancellation),
            FlowTargetKinds.NewTask => await NewTaskProblemAsync(vault, target, graph, cancellation),
            FlowTargetKinds.Pbi => Problem.Invalid("A flow runs a task, never a PBI: create a task with an action on the PBI and run the flow for that task."),
            _ => Problem.Invalid($"Target kind \"{target.Kind}\" isn't \"{FlowTargetKinds.Task}\" or \"{FlowTargetKinds.NewTask}\"."),
        };
    }

    // Approval belongs to the flow (user decision 2026-11-09, replacing the one that moved it to the task): every execution of
    // it, run by hand or by a trigger, uses the flow's mode, ask when it holds anything else.
    public static string ApprovalOf(Flow flow) => RunConfigs.IsApproval(flow.Approval) ? flow.Approval : RunConfigs.Ask;

    public async Task<Outcome<string>> CreateTaskAsync(Flow flow, FlowTargetInput target, FlowNodeInput node, TriggeredRun? triggered, CancellationToken cancellation)
    {
        if (triggered is { IsPullRequest: true, Payload.PrId: { } prId })
            return await ReviewQueueing.CreateForFlowAsync(db, prId, triggered.Trigger == FlowTriggers.PrNewComment ? triggered.Payload.Threads ?? [] : null, cancellation);

        if (triggered is { IsMail: true, Payload.Mail: { } mail })
            return Outcome<string>.Success(await CreateMailTaskAsync(flow, node, mail, cancellation));

        if (triggered is { IsDraft: true, Payload.Draft: { } draft })
            return Outcome<string>.Success(await CreateFirstTaskAsync(flow, DraftTaskCopy.Of(draft), node, null, cancellation));

        if (triggered is { IsPullRequest: false })
            return Outcome<string>.Success(await CreateFirstTaskAsync(flow, SyncTask(target, triggered), node, null, cancellation));

        var newTask = new NewTask(flow.Vault, node.Kind!, target.Title ?? "", target.Description ?? "", target.PbiId, target.Repos ?? [], RunConfig: new RunConfig(target.Approval ?? RunConfigs.Ask), ForFlow: true);
        var created = await taskCreation.CreateAsync(newTask, cancellation);

        return created.Ok ? Outcome<string>.Success(created.Value.Id) : Outcome<string>.Failure(created.Problem);
    }

    // A mail's task: its title is the mail's subject, its description starts with it and says what is attached, and the mail (.eml) and its
    // attachments are the task's files. It has no PBI, so no other execution holds it.
    private async Task<string> CreateMailTaskAsync(Flow flow, FlowNodeInput node, SyncTriggerMail mail, CancellationToken cancellation)
    {
        var files = await mailFiles.ReadAsync(flow.Vault, mail, cancellation);
        var copy = new TaskCopy(MailTaskText.TitleOf(mail), MailTaskText.DescriptionOf(mail, files), null, [], FlowTaskData.CreatedBy);
        var taskId = await CreateFirstTaskAsync(flow, copy, node, null, cancellation);

        await mailFiles.AttachAsync(taskId, files, cancellation);

        return taskId;
    }

    // One conditional update, as TaskClaims.ClaimAsync hands a task out: only an open agent task that is in no execution
    // is taken. The flow decides the agent, the kind and the run config; the task keeps the rest of its data. A task created
    // blocked for a flow (New task → Create and run) is taken by any flow's start, and opens with its hold cleared: the hold
    // only keeps the dispatcher off it.
    public async Task<Problem?> ClaimAsync(FlowExecution execution, FlowGraph graph, FlowNodeInput node, string taskId, CancellationToken cancellation)
    {
        var assignee = AgentStages.AssigneeOf(node.Agent!);
        var markers = FlowTaskData.MarkersJson(execution, node, FlowRunConfig.Of(graph, node), graph.StartRoundOf(node.Id));
        var now = DateTime.UtcNow;
        var claimed = await db.Database.ExecuteSqlAsync($"""
            update local_item
            set flow_execution_id = {execution.Id}, assignee = {assignee}, kind = {node.Kind}, status = 'open', held_by = case when status = 'blocked' then '[]'::jsonb else held_by end,
                data = coalesce(data, jsonb_build_object()) || {markers}::jsonb, updated_at = {now}
            where id = {taskId} and assignee like 'agent:%' and flow_execution_id is null
                and (status = 'open' or (status = 'blocked' and coalesce(data->>{FlowTasks.HeldFor}, '') <> ''))
            """, cancellation);

        if (claimed != 1)
            return await ClaimProblemAsync(taskId, cancellation);

        await ReloadIfTrackedAsync(taskId, cancellation);

        return null;
    }

    // A first task the run makes itself is checked as a run's other targets are, except that it is made the way the engine
    // makes a node's task: the user task types and their one-per-PBI rule don't apply, so a flow whose first node is `design` starts.
    public async Task<Problem?> CopyProblemAsync(string vault, TaskCopy copy, FlowGraph graph, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(vault, cancellation))
            return Problem.NotFound($"{vault} isn't an active vault.");

        return await NamedPbiProblemAsync(vault, new FlowTargetInput(FlowTargetKinds.NewTask, copy.PbiId, null), cancellation) ?? FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(copy.PbiId, graph, cancellation);
    }

    // Open, for any agent: the run claims it for the first node (ClaimAsync sets the agent, the kind's markers and the run config).
    public async Task<string> CreateFirstTaskAsync(Flow flow, TaskCopy first, FlowNodeInput node, string? startedOverFrom, CancellationToken cancellation)
    {
        var prefix = FlowTaskData.PrefixOf(node.Kind!);
        var title = first.Title ?? FlowTaskData.TitleOf(node, flow.Name, FlowTaskData.PbiLabelOf(first.PbiId, flow.Name), first.PbiId);
        var task = new LocalItem
        {
            Id = first.PbiId is null ? await ItemIds.NextGlobalAsync(db, prefix, cancellation) : await ItemIds.NextAsync(db, prefix, first.PbiId.Value, cancellation),
            Kind = node.Kind!,
            PbiId = first.PbiId,
            Vault = flow.Vault,
            Title = title,
            Status = ItemStatus.Open,
            Assignee = AgentStages.AnyAgent,
            Body = first.Title is null ? NamedStepBody(flow, title, first) : first.Description,
            Data = FirstTaskData(first, startedOverFrom),
            HeldBy = "[]",
        };

        db.LocalItems.Add(task);
        await db.SaveChangesAsync(cancellation);

        return task.Id;
    }

    private static TaskCopy SyncTask(FlowTargetInput target, TriggeredRun triggered)
    {
        return new TaskCopy(null, FlowTriggerText.EventText(triggered) ?? "", target.PbiId, [], FlowTaskData.CreatedBy);
    }

    private static string NamedStepBody(Flow flow, string title, TaskCopy first)
    {
        var step = FlowTaskData.StepText(title, flow.Name, null, FlowTaskData.PbiLabelOf(first.PbiId, flow.Name));

        return string.IsNullOrWhiteSpace(first.Description) ? step : string.Join(BugBatchText.Paragraphs, step, first.Description);
    }

    private static string FirstTaskData(TaskCopy first, string? startedOverFrom)
    {
        var data = new Dictionary<string, object?>(first.Data ?? new Dictionary<string, object?>()) { [ItemData.CreatedBy] = first.CreatedBy, [FlowTaskData.Repos] = first.Repos };

        if (startedOverFrom is not null)
            data[FlowTaskData.StartedOverFrom] = startedOverFrom;

        return JsonSerializer.Serialize(data, Json);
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

        return await db.WorkItems.AnyAsync(pbi => pbi.AdoId == pbiId && pbi.Vault == vault, cancellation) ? null : Problem.NotFound($"PBI {pbiId} isn't in vault {vault}.");
    }

    // The target task must be in the flow's vault and not deleted; its PBI (if any) is what its flow tasks belong to.
    private async Task<Problem?> TaskProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(target.ItemId))
            return Problem.Invalid("A task target needs itemId.");

        var task = await db.LocalItems.AsNoTracking().Where(item => item.Id == target.ItemId && item.Vault == vault && item.Status != ItemStatus.Deleted).Select(item => new { item.PbiId, item.Kind }).SingleOrDefaultAsync(cancellation);

        if (task is null)
            return Problem.NotFound($"Task {target.ItemId} isn't in vault {vault}.");

        if (!TaskActions.IsTask(task.Kind))
            return Problem.Invalid($"{target.ItemId} is a {task.Kind}, not a task: a flow runs tasks.");

        return FirstAgentProblem(graph) ?? await MissingPbiProblemAsync(task.PbiId, graph, cancellation);
    }

    // A new task has a PBI only when the run names one; that PBI must be in the vault.
    private async Task<Problem?> NewTaskProblemAsync(string vault, FlowTargetInput target, FlowGraph graph, CancellationToken cancellation)
    {
        var fields = TaskCreation.LengthProblem("Title", target.Title ?? "", TaskCreation.TitleMax)
            ?? TaskCreation.LengthProblem("Description", target.Description ?? "", TaskCreation.TextMax);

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

        if (task.Status != ItemStatus.Open && !FlowTasks.IsWaitingForFlow(task))
            return Problem.Conflict($"Task {taskId} isn't open (it is {Labels.TranslateMemberName(task.Status.ToString())}); only an open task can start a flow.");

        if (!AgentStages.IsAgentTask(task.Assignee))
            return Problem.Conflict($"Task {taskId} is assigned to {task.Assignee}, not to an agent; only an agent's task can start a flow.");

        var execution = task.FlowExecutionId;

        return execution is null ? Problem.Conflict($"Task {taskId} changed while the flow started.") : Problem.Conflict($"Task {taskId} is already in flow execution {execution}.");
    }
}
