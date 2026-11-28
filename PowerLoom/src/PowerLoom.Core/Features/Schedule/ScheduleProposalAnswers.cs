using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Schedule;

// The user's answer to a schedule proposal: Apply saves the schedule with the stored request and closes the item in one
// transaction, so a save that fails leaves the proposal open; the calendar is written after it. Anything else only closes it.
public sealed class ScheduleProposalAnswers(PowerLoomDbContext db, ScheduleService schedule, ScheduleStore store)
{
    public async Task<Outcome<ItemStatus>> CloseAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        var proposal = ScheduleProposalItem.AppliedBy(item, request);

        if (proposal is null)
            return await close();

        var sources = await schedule.SaveSourcesAsync(item.Vault, proposal.Request, cancellation);

        if (!sources.Ok)
            return Outcome<ItemStatus>.Failure(sources.Problem);

        var closed = await CommitSaveAndCloseAsync(item, request, proposal, sources.Value, close, cancellation);

        if (closed.Ok)
            await schedule.WriteCalendarAsync(item.Vault, sources.Value);

        return closed;
    }

    private async Task<Outcome<ItemStatus>> CommitSaveAndCloseAsync(LocalItem item, CloseItemRequest request, ScheduleProposalMarker proposal, ForecastSources sources, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        // The vault's turn before the item's row, the order a newer proposal takes them in.
        await store.TakeTurnAsync(item.Vault, cancellation);
        await TaskLocks.LockAndReloadAsync(db, item, cancellation);

        var closed = await SaveAndCloseAsync(item, request, proposal, sources, close, cancellation);

        if (closed.Ok)
            await transaction.CommitAsync(cancellation);

        return closed;
    }

    private async Task<Outcome<ItemStatus>> SaveAndCloseAsync(LocalItem item, CloseItemRequest request, ScheduleProposalMarker proposal, ForecastSources sources, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        var problem = await ItemClosing.CloseProblemAsync(db, item, request, cancellation);

        if (problem is not null)
            return Outcome<ItemStatus>.Failure(problem);

        var saved = await schedule.StoreAsync(item.Vault, proposal.Request, sources, cancellation);

        return saved.Ok ? await close() : Outcome<ItemStatus>.Failure(saved.Problem);
    }
}
