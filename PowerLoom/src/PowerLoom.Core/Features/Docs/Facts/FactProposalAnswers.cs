using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Infrastructure.VaultCapture;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// The user's answer to a fact proposal. Accept writes the fact with the next FACT-nnn through VaultCapture (the user's yes is
// the answer itself); Reject and a dismissal write nothing. A write that fails leaves the question open, so the answer can be retried.
//
// An accept is idempotent: it holds the question's row lock from the check to the close, so a double click, a retry or a second tab
// takes turns and the second finds the question answered. The written fact's id is kept in the question (`data.fact.writtenId`) and
// stays even when the close fails after the write, so the retry closes the question without writing the fact again.
public sealed class FactProposalAnswers(PowerLoomDbContext db, IVaultCapture capture, FactRecheckDates dates)
{
    private const string FactsKind = "facts";
    private const string Savepoint = "close";

    // Closes the item with `close`; an acceptance of a fact proposal writes the fact first, once.
    public async Task<Outcome<ItemStatus>> CloseAsync(LocalItem item, CloseItemRequest request, Func<Task<ItemStatus>> close, CancellationToken cancellation)
    {
        if (AcceptedProposalOf(item, request) is null)
            return Outcome<ItemStatus>.Success(await close());

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await LockAsync(item, cancellation);

        if (item.Status is not (ItemStatus.Open or ItemStatus.InProgress))
            return Outcome<ItemStatus>.Failure(Problem.Conflict($"{item.Id} is already {item.Status.ToString().ToLowerInvariant()}."));

        var written = await WrittenOnceAsync(item, cancellation);

        if (!written.Ok)
            return Outcome<ItemStatus>.Failure(written.Problem);

        var status = await CloseKeepingFactAsync(transaction, close, cancellation);

        await NoteWrittenAsync(item, written.Value, cancellation);
        await transaction.CommitAsync(cancellation);

        return Outcome<ItemStatus>.Success(status);
    }

    private static FactProposalData? AcceptedProposalOf(LocalItem item, CloseItemRequest request)
    {
        var isAcceptance = item.Kind == ItemKinds.Question && request.Decision == CloseDecision.Answer && FactProposalItem.IsAcceptance(request.Answers);

        return isAcceptance ? FactProposalItem.ProposalOf(item.Data) : null;
    }

    // Holds the row until the transaction ends, then reads it again: what another answer did meanwhile (the status, the written id) shows.
    private async Task LockAsync(LocalItem item, CancellationToken cancellation)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"select 1 from local_item where id = {item.Id} for update", cancellation);
        await db.Entry(item).ReloadAsync(cancellation);
    }

    // The fact is written once per question: a question that holds its fact's id (an earlier accept whose close failed) is not written again.
    private async Task<Outcome<WrittenFact>> WrittenOnceAsync(LocalItem item, CancellationToken cancellation)
    {
        var proposal = FactProposalItem.ProposalOf(item.Data)!;

        if (proposal.WrittenId is not null)
            return Outcome<WrittenFact>.Success(new WrittenFact(proposal.WrittenId, FactProposals.RegisterPathOf(proposal.Project)));

        var written = await WriteAsync(item.Vault, proposal, cancellation);

        if (written.Ok)
            await KeepWrittenIdAsync(item, written.Value, cancellation);

        return written;
    }

    private async Task KeepWrittenIdAsync(LocalItem item, WrittenFact written, CancellationToken cancellation)
    {
        item.Data = FactProposalItem.WithWrittenId(item.Data!, written.Id!);

        await db.SaveChangesAsync(cancellation);
    }

    // A close that fails after the write is undone, but not the written id: the transaction ends with the id kept.
    private static async Task<ItemStatus> CloseKeepingFactAsync(IDbContextTransaction transaction, Func<Task<ItemStatus>> close, CancellationToken cancellation)
    {
        await transaction.CreateSavepointAsync(Savepoint, cancellation);

        try
        {
            return await close();
        }
        catch
        {
            await transaction.RollbackToSavepointAsync(Savepoint, cancellation);
            await transaction.CommitAsync(cancellation);

            throw;
        }
    }

    // Says on the answered question which fact came of it.
    private async Task NoteWrittenAsync(LocalItem item, WrittenFact written, CancellationToken cancellation)
    {
        item.Resolution = $"{item.Resolution} Recorded as {written.Id} in {written.Path}.".Trim();

        await db.SaveChangesAsync(cancellation);
    }

    private async Task<Outcome<WrittenFact>> WriteAsync(string vault, FactProposalData proposal, CancellationToken cancellation)
    {
        var factDates = await dates.AfterAsync(vault, proposal.RecheckDays, cancellation);

        if (!factDates.Ok)
            return Outcome<WrittenFact>.Failure(factDates.Problem);

        var record = new NewRegisterRecord(proposal.Project, FactsKind, proposal.Claim, "", [], [], proposal.Context, proposal.CheckedIn, FactRecheckDates.Format(factDates.Value.RecheckAfter), FactRecheckDates.Format(factDates.Value.Today));
        var added = await capture.AddRegisterRecordAsync(vault, record, cancellation);

        if (!added.Ok)
            return Outcome<WrittenFact>.Failure(Problem.Invalid($"The fact was not recorded: {added.Problem.Detail}"));

        return Outcome<WrittenFact>.Success(new WrittenFact(added.Value, FactProposals.RegisterPathOf(proposal.Project)));
    }
}
