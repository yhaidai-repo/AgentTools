using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Domain.Tasks;

// A task handed to an agent and back: the claim is atomic (only an open task is claimed, so two dispatches can't hand
// out the same task); a release puts it back to open with the reason on the task (the PBI page shows it).
public static class TaskClaims
{
    // What every provider-limit reason contains ("ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC"; the
    // runner writes them, the dispatcher too): it tells a limit's hold from the other reasons on a task.
    public const string UsageLimitMarker = "limit reached, resets at";

    private const string LimitReasonMarker = "%" + UsageLimitMarker + "%";

    private static readonly KebabCaseNameTranslator Labels = new();

    // The claim's actor when a person started the run (Run now), which the run itself doesn't record.
    public const string PersonStartActor = "run-now";

    // A task of an execution that ended (a cancel included) is never handed out: a step a stopped run left open, or a re-run of it, would be a paid run nobody asked for.
    public static async Task<bool> ClaimAsync(PowerLoomDbContext db, string taskId, string actor, CancellationToken cancellation)
    {
        var now = DateTime.UtcNow;
        var claimed = await db.LocalItems.Where(item => item.Id == taskId && item.Status == ItemStatus.Open && (item.FlowExecutionId == null || !db.FlowExecutions.Any(execution => execution.Id == item.FlowExecutionId && FlowTasks.FinishedExecutions.Contains(execution.Status))))
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.InProgress).SetProperty(item => item.HeldBy, "[]").SetProperty(item => item.UpdatedAt, now), cancellation);

        if (claimed == 0)
            return false;

        db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.Item, EntityId = taskId, FromStatus = Labels.TranslateMemberName(nameof(ItemStatus.Open)), ToStatus = Labels.TranslateMemberName(nameof(ItemStatus.InProgress)), Actor = actor });
        await db.SaveChangesAsync(cancellation);

        return true;
    }

    // Back to the dispatcher without counting an attempt; only a task still in progress.
    public static async Task<bool> ReleaseAsync(PowerLoomDbContext db, string taskId, string reason, string actor, CancellationToken cancellation)
    {
        var task = await db.LocalItems.SingleOrDefaultAsync(item => item.Id == taskId, cancellation);

        if (task is null || task.Status != ItemStatus.InProgress)
            return false;

        task.HeldBy = JsonSerializer.Serialize(new[] { reason });
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, actor, null, cancellation);

        return true;
    }

    // Blocked for a person with the reasons on the task: nothing would start it again on its own (a gate refused it).
    public static async Task BlockAsync(PowerLoomDbContext db, string taskId, IReadOnlyList<string> reasons, string actor, CancellationToken cancellation)
    {
        var task = await db.LocalItems.SingleAsync(item => item.Id == taskId, cancellation);

        task.HeldBy = JsonSerializer.Serialize(reasons);
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Blocked, actor, null, cancellation);
    }

    // A provider's usage limit holds every open task of its agents in one statement: the reason is added to the task's other
    // holds, a limit reason from an earlier dispatch is replaced by it, and a task that already carries it is left alone.
    public static Task<int> HoldAllAsync(PowerLoomDbContext db, IReadOnlyList<string> taskIds, string reason, CancellationToken cancellation)
    {
        var ids = taskIds.ToArray();

        return db.Database.ExecuteSqlAsync($$"""
            update local_item
            set held_by = coalesce((select jsonb_agg(entry) from jsonb_array_elements(held_by) entry where entry #>> '{}' not like {{LimitReasonMarker}}), '[]'::jsonb) || to_jsonb({{reason}}::text)
            where id = any({{ids}}) and status = 'open' and not (held_by @> to_jsonb({{reason}}::text))
            """, cancellation);
    }

    public static Task<int> HoldAsync(PowerLoomDbContext db, string taskId, IReadOnlyList<string> reasons, CancellationToken cancellation)
    {
        var held = JsonSerializer.Serialize(reasons);

        return db.LocalItems.Where(item => item.Id == taskId && item.HeldBy != held).ExecuteUpdateAsync(set => set.SetProperty(item => item.HeldBy, held), cancellation);
    }
}
