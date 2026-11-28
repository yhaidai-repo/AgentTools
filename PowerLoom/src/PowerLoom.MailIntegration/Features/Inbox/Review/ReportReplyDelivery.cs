using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Sends an approved report's reply: whoever sends it holds the claim (reply_sending_at), and only a sent reply sets replied_at.
public sealed class ReportReplyDelivery(PowerLoomDbContext db, ReportReplies replies, TimeProvider clock)
{
    // A claim this old was left by a process that stopped while sending.
    public static readonly TimeSpan ClaimKept = TimeSpan.FromMinutes(10);

    private const string NoText = "Write the reply to send.";
    private const string NoReplyDue = "Only an approved report whose reply was meant but didn't go out, and isn't being sent, takes a reply: reload it.";

    public async Task<Outcome<SentReportReply>> ResendAsync(Guid id, string? text, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(text))
            return Refused(Problem.Invalid(NoText));

        var reply = text.Trim();

        if (await ClaimAsync(id, reply, cancellation) == 0)
            return Refused(await RefusalOfAsync(id, cancellation));

        // Not the request's token from here on: a caller who leaves must not leave a sent reply unrecorded.
        var replyError = await DeliverAsync(id, await TargetAsync(id), reply);

        return Outcome<SentReportReply>.Success(new SentReportReply(replyError is null, replyError));
    }

    // The caller holds the claim. Why the reply didn't go out; null once it is sent.
    public async Task<string?> DeliverAsync(Guid id, ReplyTarget target, string text)
    {
        var replyError = await replies.SendAsync(target, text, CancellationToken.None);
        DateTime? repliedAt = replyError is null ? Now : null;

        await RowOf(id).ExecuteUpdateAsync(set => set
            .SetProperty(row => row.RepliedAt, repliedAt)
            .SetProperty(row => row.ReplySendingAt, (DateTime?)null));

        return replyError;
    }

    // One conditional update: of two sends arriving together one gets the claim, so one mail goes out.
    private Task<int> ClaimAsync(Guid id, string reply, CancellationToken cancellation)
    {
        DateTime? now = Now;

        return RowOf(id)
            .WhereReplyDue(Now)
            .ExecuteUpdateAsync(set => set
                .SetProperty(row => row.ReplyText, reply)
                .SetProperty(row => row.ReplySendingAt, now), cancellation);
    }

    private async Task<Problem> RefusalOfAsync(Guid id, CancellationToken cancellation)
    {
        var exists = await RowOf(id).AnyAsync(cancellation);

        return exists ? Problem.Conflict(NoReplyDue) : ReceivedReportQueries.NoReport(id);
    }

    private Task<ReplyTarget> TargetAsync(Guid id)
    {
        return RowOf(id).Select(row => new ReplyTarget(row.Sender, row.Subject, row.MessageId)).SingleAsync();
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private IQueryable<ReceivedProblemReport> RowOf(Guid id) => db.Set<ReceivedProblemReport>().Where(row => row.Id == id);

    private static Outcome<SentReportReply> Refused(Problem problem) => Outcome<SentReportReply>.Failure(problem);
}
