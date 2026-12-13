using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Features.Docs.Records;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Infrastructure.VaultCapture;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// The user's answer to a fact proposal. Choosing a register (Accept of an older question means a fact) writes the record with the
// next FACT-, KI- or OQ-nnn through VaultCapture (the user's choice is the answer itself); Reject and a dismissal write nothing. A write
// that fails leaves the question open, so the answer can be retried.
//
// A choice is idempotent: it holds the question's row lock from the check to the close, so a double click, a retry or a second tab
// takes turns and the second finds the question answered. The written record's id is kept in the question (`data.fact.writtenId`) and
// stays even when the close fails after the write, so the retry closes the question without writing the record again.
//
// Any close of a proposal (a register, Reject or a dismissal) also closes the open proposals of its project that say the same, in the same
// transaction (FactProposalDuplicates).
public sealed class FactProposalAnswers(PowerLoomDbContext db, IVaultCapture capture, FactRecheckDates dates, FactProposalDuplicates duplicates)
{
    private const string Savepoint = "close";

    // Closes the item with `close`; a register choice on a proposal writes the record first, once.
    public async Task<Outcome<ItemStatus>> CloseAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        var kind = ChosenKindOf(item, request);

        if (kind is null)
            return await CloseWithoutRecordAsync(item, request, close, cancellation);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await TaskLocks.LockAndReloadAsync(db, item, cancellation);

        if (item.Status is not (ItemStatus.Open or ItemStatus.InProgress))
            return Outcome<ItemStatus>.Failure(Problem.Conflict($"{item.Id} is already {item.Status.ToString().ToLowerInvariant()}."));

        var written = await WrittenOnceAsync(item, kind, cancellation);

        if (!written.Ok)
            return Outcome<ItemStatus>.Failure(written.Problem);

        var closed = await CloseKeepingFactAsync(transaction, () => CloseWithDuplicatesAsync(item, request, close, cancellation), cancellation);

        if (closed.Ok)
            await NoteWrittenAsync(item, written.Value, cancellation);

        await transaction.CommitAsync(cancellation);

        return closed;
    }

    // A reject, a dismissal or an answer that names no register writes nothing, but still closes the proposals that say the same.
    private async Task<Outcome<ItemStatus>> CloseWithoutRecordAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        if (!IsProposal(item))
            return await close();

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var closed = await CloseWithDuplicatesAsync(item, request, close, cancellation);

        await transaction.CommitAsync(cancellation);

        return closed;
    }

    private async Task<Outcome<ItemStatus>> CloseWithDuplicatesAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        var closed = await close();

        if (closed.Ok)
            await duplicates.CloseSameAsAsync(item, closed.Value, ChoiceTextOf(request), cancellation);

        return closed;
    }

    private static string ChoiceTextOf(CloseItemRequest request) => request.Decision == CloseDecision.Dismiss ? "dismissed" : FactProposalItem.ButtonChosenIn(request.Answers) ?? "answered";

    private static bool IsProposal(LocalItem item) => item.Kind == ItemKinds.Question && FactProposalItem.ProposalOf(item.Data) is not null;

    private static string? ChosenKindOf(LocalItem item, CloseItemRequest request)
    {
        var isAnswer = IsProposal(item) && request.Decision == CloseDecision.Answer;

        return isAnswer ? FactProposalItem.ChoiceOf(request.Answers) : null;
    }

    // The record is written once per question: a question that holds its record's id (an earlier choice whose close failed) is not written again.
    private async Task<Outcome<WrittenFact>> WrittenOnceAsync(LocalItem item, string kind, CancellationToken cancellation)
    {
        var proposal = FactProposalItem.ProposalOf(item.Data)!;

        if (proposal.WrittenId is not null)
            return Outcome<WrittenFact>.Success(new WrittenFact(proposal.WrittenId, proposal.WrittenPath ?? ProposalKinds.RegisterPathOf(proposal.Project, kind)));

        var written = await WriteAsync(item.Vault, proposal, kind, cancellation);

        if (written.Ok)
            await KeepWrittenIdAsync(item, written.Value, cancellation);

        return written;
    }

    private async Task KeepWrittenIdAsync(LocalItem item, WrittenFact written, CancellationToken cancellation)
    {
        item.Data = FactProposalItem.WithWritten(item.Data!, written.Id!, written.Path!);

        await db.SaveChangesAsync(cancellation);
    }

    // A close that fails after the write is undone, but not the written id: the transaction ends with the id kept.
    private static async Task<Outcome<ItemStatus>> CloseKeepingFactAsync(IDbContextTransaction transaction, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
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

    // Says on the answered question which record came of it.
    private async Task NoteWrittenAsync(LocalItem item, WrittenFact written, CancellationToken cancellation)
    {
        item.Resolution = $"{item.Resolution} Recorded as {written.Id} in {written.Path}.".Trim();

        await db.SaveChangesAsync(cancellation);
    }

    private async Task<Outcome<WrittenFact>> WriteAsync(string vault, FactProposalData proposal, string kind, CancellationToken cancellation)
    {
        var record = await RecordOfAsync(vault, proposal, kind, cancellation);

        if (!record.Ok)
            return Outcome<WrittenFact>.Failure(record.Problem);

        var added = await capture.AddRegisterRecordAsync(vault, record.Value, cancellation);

        if (!added.Ok)
            return Outcome<WrittenFact>.Failure(Problem.Invalid($"The record was not added: {added.Problem.Detail}"));

        return Outcome<WrittenFact>.Success(new WrittenFact(added.Value, ProposalKinds.RegisterPathOf(proposal.Project, kind)));
    }

    private async Task<Outcome<NewRegisterRecord>> RecordOfAsync(string vault, FactProposalData proposal, string kind, CancellationToken cancellation)
    {
        if (kind != ProposalKinds.Fact)
            return Outcome<NewRegisterRecord>.Success(new NewRegisterRecord(proposal.Project, ProposalKinds.CaptureKindOf(kind), proposal.Claim, EvidenceText(proposal), [], [], proposal.Context));

        var factDates = await dates.AfterAsync(vault, proposal.RecheckDays, cancellation);

        if (!factDates.Ok)
            return Outcome<NewRegisterRecord>.Failure(factDates.Problem);

        return Outcome<NewRegisterRecord>.Success(new NewRegisterRecord(proposal.Project, ProposalKinds.CaptureKindOf(ProposalKinds.Fact), proposal.Claim, "", [], [], proposal.Context, proposal.CheckedIn, FactRecheckDates.Format(factDates.Value.RecheckAfter), FactRecheckDates.Format(factDates.Value.Today)));
    }

    // A known issue and an open question carry text: the claim, then where it was checked as the evidence.
    private static string EvidenceText(FactProposalData proposal)
    {
        var evidence = string.IsNullOrWhiteSpace(proposal.CheckedIn) ? null : new[] { proposal.CheckedIn };

        return FindingRecordText.Of(proposal.Claim, new FindingData("", proposal.Project, null, null, Evidence: evidence));
    }
}
