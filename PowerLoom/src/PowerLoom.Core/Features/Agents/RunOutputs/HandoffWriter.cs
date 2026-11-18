using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs;

// A hand-off row (the `handoff` table is written with SQL until it is mapped, plan stage 5) recorded once its target item exists.
public static class HandoffWriter
{
    public static async Task WriteAsync(PowerLoomDbContext db, ItemHandoffSpec? handoff, long runId, string toItemId, CancellationToken cancellation)
    {
        if (handoff is null)
            return;

        var refs = handoff.Refs.GetRawText();

        await db.Database.ExecuteSqlAsync($"""
            insert into handoff(from_task_id, from_agent, from_run_id, to_kind, to_item_id, intent, gate, body, refs)
            values ({handoff.FromTaskId}, {handoff.FromAgent}, {runId}, {handoff.ToKind}, {toItemId}, {handoff.Intent}, {handoff.Gate}, {handoff.Body}, {refs}::jsonb)
            """, cancellation);
    }
}
