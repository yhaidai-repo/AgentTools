using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.MailIntegration.Features.Replies;

// Asks the user to edit and send a reply (a run whose approval is ask): one open proposal per mail task, which the run doesn't wait for.
// A mail that got its reply gets no proposal.
public sealed class MailReplyProposals(PowerLoomDbContext db, MailReplyTargets targets, MailReplyClaims claims)
{
    public async Task<Outcome<ProposedMailReply>> ProposeAsync(MailReplyRequest request, string actor, CancellationToken cancellation)
    {
        var draft = MailReplies.TextOf(request.Text);

        if (!draft.Ok)
            return Refused(draft.Problem);

        var target = await targets.TargetAsync(request.TaskId, cancellation);

        if (!target.Ok)
            return Refused(target.Problem);

        return await AskAsync(request with { Text = draft.Value }, actor, target.Value, cancellation);
    }

    // In one transaction under the mail task's turn, so two proposals can't both stay open. An answer in progress holds its proposal's row:
    // this waits for it, and only then looks whether the mail was answered.
    private async Task<Outcome<ProposedMailReply>> AskAsync(MailReplyRequest request, string actor, MailReplyTarget target, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await TakeTurnAsync(request.TaskId, cancellation);

        var open = await MailReplyProposalItem.LockOpenOf(db, request.TaskId).ToListAsync(cancellation);
        var answered = await claims.ProblemAsync(target.MailId, cancellation);

        if (answered is not null)
            return Refused(answered);

        await CancelAsync(open, actor, request.RunId, cancellation);

        var itemId = await CreateAsync(request, target, cancellation);

        await transaction.CommitAsync(cancellation);

        return Outcome<ProposedMailReply>.Success(new ProposedMailReply(itemId));
    }

    private Task TakeTurnAsync(string taskId, CancellationToken cancellation)
    {
        var turn = $"mail-reply-proposal:{taskId}";

        return db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({turn}, 0))", cancellation);
    }

    private async Task CancelAsync(List<LocalItem> open, string actor, long? runId, CancellationToken cancellation)
    {
        foreach (var item in open)
        {
            await ItemStatusChange.SetAsync(db, item, ItemStatus.Cancelled, actor, runId, cancellation);
        }
    }

    private Task<string> CreateAsync(MailReplyRequest request, MailReplyTarget target, CancellationToken cancellation)
    {
        var title = $"Send a reply to \"{target.Subject}\"?";
        var body = $"The reply goes to {target.To}, from the mailbox \"{target.Mailbox.Name}\" that received the mail of task {request.TaskId}.\n\nEdit it if needed, then choose {MailReplyProposalItem.Send}. Nothing is mailed unless you do.";
        var data = MailReplyProposalItem.DataOf(new MailReplyProposalMarker(request.TaskId), request.Text);

        return HumanTasks.CreateAsync(db, new NewHumanTask(null, title, body, request.RunId, data, target.Vault), cancellation);
    }

    private static Outcome<ProposedMailReply> Refused(Problem problem) => Outcome<ProposedMailReply>.Failure(problem);
}
