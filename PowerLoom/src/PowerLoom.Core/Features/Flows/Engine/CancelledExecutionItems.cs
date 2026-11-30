using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Engine;

// The person items only a cancelled execution needs (its approvals, worker hand-offs and "hours spent" question, any other task or
// question it raised for a person) are dismissed with it: nobody can act on them for a run that no longer exists, and an open one holds
// the next run on the same PBI until a person deletes it. Findings stay: they are the user's decisions and outlive the execution. Items
// of another execution, or of the PBI without an execution, are not touched.
public static class CancelledExecutionItems
{
    private const string Reason = "The flow execution was cancelled before this was answered.";

    public static async Task DismissAsync(PowerLoomDbContext db, string executionId, string actor, CancellationToken cancellation)
    {
        var open = await db.LocalItems
            .FromSql($"select * from local_item where assignee = 'human' and kind <> 'finding' and status in ('open', 'in-progress') and (flow_execution_id = {executionId} or data->'timeSpent'->>'executionId' = {executionId})")
            .ToListAsync(cancellation);

        foreach (var item in open)
        {
            item.Resolution = Reason;
            await ItemStatusChange.SetAsync(db, item, ItemStatus.Dismissed, actor, null, cancellation);
        }
    }
}
