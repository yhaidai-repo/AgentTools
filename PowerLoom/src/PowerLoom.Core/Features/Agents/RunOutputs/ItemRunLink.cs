using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;
using System.Text.Json.Nodes;

namespace PowerLoom.Features.Agents.RunOutputs;

// An item a run makes for a person belongs to the task the run works for and, through it, to that task's flow execution, so the Tasks
// page shows it in the run's group. What the caller set wins; an execution that is already finished or cancelled is never inherited
// (the items output writes nothing into a cancelled one either), the item keeps its parent only.
public static class ItemRunLink
{
    public static async Task<ItemSpec> ApplyAsync(OutputContext context, ItemSpec spec, CancellationToken cancellation)
    {
        if (context.RunId <= 0 || !IsForPerson(spec) || (spec.ParentId is not null && spec.FlowExecutionId is not null))
            return spec;

        var link = await TaskLinkAsync(context, cancellation);
        var execution = spec.FlowExecutionId ?? await ActiveExecutionAsync(context.Db, link.FlowExecutionId, cancellation);

        return spec with { ParentId = spec.ParentId ?? link.TaskId, FlowExecutionId = execution };
    }

    // An item a run asks a person outside its outputs (a fact proposal, a reply to approve) goes where the items output puts one, with the
    // node and round of the run's task as a question the run creates carries them, so its execution shows it and waits for it.
    public static async Task<RunItemPlace> PlaceOfAsync(PowerLoomDbContext db, long? runId, CancellationToken cancellation)
    {
        if (runId is not > 0)
            return RunItemPlace.None;

        var task = await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == runId && run.ItemId != null)
            .Join(db.LocalItems, run => run.ItemId, item => item.Id, (run, item) => new { item.Id, item.FlowExecutionId, item.Data })
            .FirstOrDefaultAsync(cancellation);

        if (task is null)
            return RunItemPlace.None;

        var execution = await ActiveExecutionAsync(db, task.FlowExecutionId, cancellation);

        return execution is null ? new RunItemPlace(task.Id, null, null, null) : new RunItemPlace(task.Id, execution, FlowTaskData.NodeIdOf(task.Data), ItemData.IntOf(task.Data, FlowTaskData.Round));
    }

    // The item's data with the place's node and round; unchanged outside an execution.
    public static string WithFlowMarkers(string data, RunItemPlace place)
    {
        if (place.FlowExecutionId is null)
            return data;

        var root = JsonNode.Parse(data)!.AsObject();

        if (place.FlowNodeId is not null)
        {
            root[FlowTaskData.NodeId] = place.FlowNodeId;
        }

        if (place.FlowRound is not null)
        {
            root[FlowTaskData.Round] = place.FlowRound;
        }

        return root.ToJsonString();
    }

    private static bool IsForPerson(ItemSpec spec) => spec.Assignee == HumanTasks.Assignee && spec.Kind != ItemKinds.Finding;

    public static async Task<RunTaskLink> TaskLinkAsync(OutputContext context, CancellationToken cancellation)
    {
        context.TaskLink ??= await ReadLinkAsync(context, cancellation);

        return context.TaskLink;
    }

    private static async Task<RunTaskLink> ReadLinkAsync(OutputContext context, CancellationToken cancellation)
    {
        var db = context.Db;
        var link = await db.AgentRuns.AsNoTracking()
            .Where(run => run.Id == context.RunId && run.ItemId != null)
            .Select(run => new { TaskId = run.ItemId, Task = db.LocalItems.Where(item => item.Id == run.ItemId).Select(item => new { item.FlowExecutionId, item.Data }).FirstOrDefault() })
            .FirstOrDefaultAsync(cancellation);

        return link is null ? RunTaskLink.None : new RunTaskLink(link.TaskId, link.Task?.FlowExecutionId, RunModels.StoredIn(link.Task?.Data));
    }

    // Read with a shared row lock held to the end of the step, like the items output does, so a cancel waits for this commit.
    private static async Task<string?> ActiveExecutionAsync(PowerLoomDbContext db, string? executionId, CancellationToken cancellation)
    {
        if (executionId is null)
            return null;

        var statuses = await db.Database.SqlQuery<string>($"select status as \"Value\" from flow_execution where id = {executionId} for share").ToListAsync(cancellation);
        var status = statuses.FirstOrDefault();

        return status is null || FlowTasks.FinishedExecutions.Contains(status) ? null : executionId;
    }
}
