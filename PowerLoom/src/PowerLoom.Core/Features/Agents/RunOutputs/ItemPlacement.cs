using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Agents.RunOutputs;

// Where an agent task made inside a flow execution goes, decided on the database as it is when the step writes (the runner's
// placementOf): the node's task is found by its key under an advisory lock, so two predecessors handing off at once meet one task.
public static class ItemPlacement
{
    private static readonly ItemStatus[] Open = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked];

    public static async Task<ItemPlacementDecision> DecideAsync(PowerLoomDbContext db, ItemFlowSpec flow, CancellationToken cancellation)
    {
        if (!flow.Joins)
            return new ItemPlacementDecision(ItemPlacementKind.Pinned, null, null, []);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtext({flow.NodeKey}))", cancellation);

        var existing = (await db.LocalItems.FromSql($"select * from local_item where data->>'key' = {flow.NodeKey}").ToListAsync(cancellation)).FirstOrDefault();

        if (existing is not null && !Open.Contains(existing.Status))
            return new ItemPlacementDecision(ItemPlacementKind.Pinned, null, null, []);

        var review = await ApprovalReviewAsync(db, flow, cancellation);

        return existing is not null
            ? new ItemPlacementDecision(ItemPlacementKind.Attach, existing, review, [])
            : new ItemPlacementDecision(ItemPlacementKind.Node, null, review, await PredecessorTasksAsync(db, flow, cancellation));
    }

    // The latest review the sender's task handed to a person with gate approve: what must be approved before what follows starts.
    private static async Task<string?> ApprovalReviewAsync(PowerLoomDbContext db, ItemFlowSpec flow, CancellationToken cancellation)
    {
        if (flow.ApprovalFromTaskId is null)
            return null;

        var found = await db.Database
            .SqlQuery<string>($"select to_item_id as \"Value\" from handoff where from_task_id = {flow.ApprovalFromTaskId} and intent = 'review' and gate = 'approve' order by id desc limit 1")
            .ToListAsync(cancellation);

        return found.FirstOrDefault();
    }

    // The tasks of the node's other required predecessors that exist already: the node waits for all of them (fan-in).
    private static async Task<List<string>> PredecessorTasksAsync(PowerLoomDbContext db, ItemFlowSpec flow, CancellationToken cancellation)
    {
        if (flow.PredecessorKeys.Count == 0)
            return [];

        var keys = flow.PredecessorKeys.ToArray();

        return await db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where data->>'key' = any({keys})").ToListAsync(cancellation);
    }

    // The waits of a task: its own base waits, then what the placement adds, without repeats.
    public static List<string> WaitsOf(ItemSpec spec, ItemPlacementDecision placement)
    {
        return [.. (spec.Waits ?? []).Concat(placement.PredecessorIds).Concat(placement.Review is null ? [] : [placement.Review]).Distinct()];
    }

    public static JsonObject Merged(JsonObject data, System.Text.Json.JsonElement extra)
    {
        foreach (var property in JsonNode.Parse(extra.GetRawText())!.AsObject().ToList())
            data[property.Key] = property.Value?.DeepClone();

        return data;
    }
}
