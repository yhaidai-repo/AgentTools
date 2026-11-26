using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows.Coordinator;

// What waits in the execution when a Coordinator's run begins: all of it listed for its first message and marked as shown to that run, so
// the same items don't wake the entry again while it goes or once it succeeded (CoordinatorItems). Items raised while the run works are
// not marked and wake it after the run.
public static class CoordinatorClaim
{
    private static readonly KebabCaseNameTranslator Labels = new();

    public static async Task<Outcome<CoordinatorOpenItems>> ClaimAsync(PowerLoomDbContext db, long runId, CancellationToken cancellation)
    {
        var scope = await CoordinatorScope.OfRunAsync(db, runId, cancellation);

        if (!scope.Ok)
            return Outcome<CoordinatorOpenItems>.Failure(scope.Problem);

        var items = await CoordinatorItems.OpenAsync(db, scope.Value, cancellation);

        await CoordinatorItems.MarkSeenAsync(db, items.Select(item => item.Id).ToList(), runId, cancellation);

        return Outcome<CoordinatorOpenItems>.Success(new CoordinatorOpenItems(items.Select(OpenItemOf).ToList()));
    }

    private static CoordinatorOpenItem OpenItemOf(LocalItem item)
    {
        return new CoordinatorOpenItem(item.Id, item.Kind, item.Title, Labels.TranslateMemberName(item.Status.ToString()), CoordinatorItems.RaisedByOf(item), CoordinatorPersonOnly.ReasonOf(item));
    }
}
