using PowerLoom.Contracts;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// Soft delete (user decision 2026-10-01): the item disappears from the pages, notes and blockers, but stays in the
// database so no agent creates it again and the history stays complete. A task an agent is working on can't be deleted.
public static class ItemDeletion
{
    private const string Actor = "human";
    private const string PullRequestKey = "prId";

    // Every question and task may be deleted, a test, meeting or vault-review task and a task type of its own too; results
    // are agent output, not work items. A review task is deleted with its review (review_delete) once it has one.
    private static readonly string[] NotDeletable = [ItemKinds.ResearchResult, ItemKinds.TestReport, ItemKinds.DemonstrationResult];

    public static bool IsDeletable(LocalItem item) => KindProblem(item) is null && item.Status is not (ItemStatus.InProgress or ItemStatus.Deleted);

    public static async Task<Outcome<string>> DeleteAsync(PowerLoomDbContext db, int? adoId, string itemId, CancellationToken cancellation)
    {
        var item = await ItemScope.FindAsync(db, adoId, itemId, cancellation);

        if (item is null)
            return Outcome<string>.Failure(Problem.NotFound($"{itemId} is not a question or task of {ItemScope.PbiLabel(adoId)}."));

        var kindProblem = KindProblem(item);

        if (kindProblem is not null)
            return Outcome<string>.Failure(kindProblem);

        if (item.Status == ItemStatus.Deleted)
            return Outcome<string>.Failure(Problem.Conflict($"{itemId} is already deleted."));

        if (item.Status == ItemStatus.InProgress)
            return Outcome<string>.Failure(Problem.Conflict($"{itemId} is being worked on by an agent; try again when the run has ended."));

        await DeleteHeldAsync(db, item, cancellation);

        return Outcome<string>.Success(item.Id);
    }

    // Deleting an open question about a partial result closes it without a choice, so its task is blocked with the delete.
    private static async Task DeleteHeldAsync(PowerLoomDbContext db, LocalItem item, CancellationToken cancellation)
    {
        await using var ownTransaction = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(cancellation) : null;
        var wasOpen = item.Status == ItemStatus.Open;

        await ItemStatusChange.SetAsync(db, item, ItemStatus.Deleted, Actor, null, cancellation);
        await ClosedItemHolds.ForgetAsync(db, item.Id, cancellation);

        if (wasOpen)
            await PartialResultAnswers.ApplyAsync(db, item, Actor, cancellation);

        if (ownTransaction is not null)
            await ownTransaction.CommitAsync(cancellation);
    }

    private static Problem? KindProblem(LocalItem item)
    {
        if (NotDeletable.Contains(item.Kind))
            return Problem.NotFound($"{item.Id} is a {item.Kind}, not a question or task: it can't be deleted.");

        var prId = item.Kind == ItemKinds.Review ? ItemData.IntOf(item.Data, PullRequestKey) : null;

        return prId is null ? null : Problem.Conflict($"{item.Id} is the task of review {prId}: delete the review with review_delete, or cancel the task.");
    }
}
