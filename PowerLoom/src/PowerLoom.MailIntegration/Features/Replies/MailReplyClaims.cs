using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Replies;

// The one reply a mail gets, claimed on the stored mail (`mail_message`) so that every task of that mail shares it. Each change is saved
// in a context of its own: a claim must last whatever becomes of the caller's transaction, else a mail that left could be sent again.
// A singleton, since only one may open scopes (Wolverine refuses an endpoint that has to locate services).
public sealed class MailReplyClaims(IServiceScopeFactory scopes, TimeProvider clock)
{
    private const string AlreadySent = "A reply to this mail was already sent.";

    // Takes the mail's reply; the problem when it can't be taken. One conditional update: of two sends arriving together one gets it.
    public Task<Problem?> ClaimAsync(long mailId, CancellationToken cancellation)
    {
        return InOwnContextAsync(async db =>
        {
            DateTime? now = Now;

            var claimed = await db.MailMessages
                .Where(row => row.Id == mailId && row.ReplyClaimedAt == null && row.ReplySentAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplyClaimedAt, now), cancellation);

            return claimed == 1 ? null : await ProblemOfAsync(db, mailId, cancellation) ?? Problem.Conflict(AlreadySent);
        });
    }

    // Why the mail takes no reply, or null while nobody has claimed it.
    public Task<Problem?> ProblemAsync(long mailId, CancellationToken cancellation)
    {
        return InOwnContextAsync(db => ProblemOfAsync(db, mailId, cancellation));
    }

    // The mail keeps the claim for good, and the task that replied says when and who (`data.mailReply`).
    public Task RecordSentAsync(long mailId, string taskId, string actor)
    {
        return InOwnContextAsync(async db =>
        {
            DateTime? sentAt = Now;
            var now = Now;

            await db.MailMessages.Where(row => row.Id == mailId).ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplySentAt, sentAt));

            return await db.Database.ExecuteSqlAsync($"""
                update local_item set data = data || jsonb_build_object('mailReply', jsonb_build_object('sentAt', {now}, 'actor', {actor})), updated_at = {now}
                where id = {taskId}
                """);
        });
    }

    public Task ReleaseAsync(long mailId)
    {
        return InOwnContextAsync(db => db.MailMessages.Where(row => row.Id == mailId).ExecuteUpdateAsync(set => set.SetProperty(row => row.ReplyClaimedAt, (DateTime?)null)));
    }

    private static async Task<Problem?> ProblemOfAsync(PowerLoomDbContext db, long mailId, CancellationToken cancellation)
    {
        var reply = await db.MailMessages.AsNoTracking().Where(row => row.Id == mailId).Select(row => new { row.ReplyClaimedAt, row.ReplySentAt }).SingleOrDefaultAsync(cancellation);

        if (reply is null)
            return Problem.Conflict(MailReplyTargets.CopyGone);

        if (reply.ReplySentAt is not null)
            return Problem.Conflict(AlreadySent);

        return reply.ReplyClaimedAt is { } startedAt ? Problem.Conflict($"A send started at {startedAt:u} didn't finish and may have gone out.") : null;
    }

    private async Task<T> InOwnContextAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        await using var scope = scopes.CreateAsyncScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;
}
