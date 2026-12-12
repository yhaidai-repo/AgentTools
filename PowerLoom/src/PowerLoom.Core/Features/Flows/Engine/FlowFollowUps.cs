using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Engine;

// The follow-up tasks an agent made on the PBI before the execution (a refinement task asking for the answers, say) redo what the
// execution's steps do, and each would wait for the other (the other-agents wait). Starting an execution, or reopening its steps, cancels
// the open ones of the steps' kinds instead of pulling them in: a pulled-in duplicate would run the same work again or keep the
// execution open. A person's own task, a running one and a task of any execution are left alone. The execution page lists them (`retiredBy`).
public static class FlowFollowUps
{
    public const string RetiredByKey = "retiredBy";

    // Open or blocked only: a task with a run working is not touched.
    public static async Task<List<string>> RetireAsync(PowerLoomDbContext db, FlowExecution execution, IReadOnlyCollection<string> kinds, string replacedBy, CancellationToken cancellation)
    {
        if (execution.TargetPbiId is not { } pbiId || kinds.Count == 0)
            return [];

        var kindNames = kinds.ToArray();
        var followUps = await db.LocalItems
            .FromSql($"select * from local_item where flow_execution_id is null and pbi_id = {pbiId} and assignee like 'agent:%' and status in ('open', 'blocked') and data->>'createdBy' = {ItemData.CreatedByAgent} and kind = any({kindNames}) order by id")
            .ToListAsync(cancellation);

        foreach (var followUp in followUps)
            await CancelAsync(db, followUp, execution.Id, replacedBy, cancellation);

        return followUps.Select(followUp => followUp.Id).ToList();
    }

    private static Task CancelAsync(PowerLoomDbContext db, LocalItem followUp, string executionId, string replacedBy, CancellationToken cancellation)
    {
        followUp.Resolution = $"Replaced by {replacedBy} of {executionId}: the flow's step does this work";
        followUp.Data = ItemDataEdits.With(followUp.Data, RetiredByKey, executionId);

        return ItemStatusChange.SetAsync(db, followUp, ItemStatus.Cancelled, FlowAdvancer.Actor, null, cancellation);
    }
}
