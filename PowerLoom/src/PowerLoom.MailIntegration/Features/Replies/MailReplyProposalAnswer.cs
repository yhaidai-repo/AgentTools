using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Tasks.CloseItem;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.MailIntegration.Features.Replies;

// The user's answer to a proposed reply: Send mails the text as they left it and then closes the task, so a reply that doesn't go out
// leaves the task open. Anything else only closes it.
public sealed class MailReplyProposalAnswer(PowerLoomDbContext db, MailReplies replies) : IProposalAnswer
{
    public bool IsFor(LocalItem item) => MailReplyProposalItem.ProposalOf(item.Data) is not null;

    public async Task<Outcome<ItemStatus>> CloseAsync(LocalItem item, CloseItemRequest request, Func<Task<Outcome<ItemStatus>>> close, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        // The row is held until the close, and the close checked before the send: nothing may refuse it once the mail has left.
        await TaskLocks.LockAndReloadAsync(db, item, cancellation);

        var problem = await ItemClosing.CloseProblemAsync(db, item, request, cancellation) ?? await SendProblemAsync(item, request, cancellation);

        if (problem is not null)
            return Outcome<ItemStatus>.Failure(problem);

        var closed = await close();

        if (closed.Ok)
            await transaction.CommitAsync(CancellationToken.None);

        return closed;
    }

    // Why the answer's reply didn't go out; null once it is sent, or when the answer sends nothing.
    private async Task<Problem?> SendProblemAsync(LocalItem item, CloseItemRequest request, CancellationToken cancellation)
    {
        var reply = MailReplyProposalItem.ReplyToSend(item, request);

        if (reply is null)
            return null;

        var proposal = MailReplyProposalItem.ProposalOf(item.Data)!;
        var sent = await replies.SendAsync(proposal.TaskId, MailReplyProposalItem.AlsoAnsweredOf(proposal), reply, FactProposalGuard.Person, null, cancellation);

        if (!sent.Ok)
            return Problem.Conflict(sent.Problem.Detail);

        return sent.Value.Ok ? null : Problem.Conflict(sent.Value.Detail);
    }
}
