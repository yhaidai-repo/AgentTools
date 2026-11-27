using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Reports;

// Sends a draft once, within its send window and the daily cap.
public sealed class ProblemReportSending(PowerLoomDbContext db, ProblemReportRoutes routes, TrustedSends sends, TimeProvider clock)
{
    public const string SendLock = "problem-report-send";

    // One report is sent at a time: two requests arriving together can neither send a draft twice nor pass the cap.
    public async Task<Outcome<MailServerCheck>> SendAsync(Guid id, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        if (!await TryLockAsync(cancellation))
            return Refused(Problem.Conflict("Another problem report is being sent: try again in a moment."));

        var outcome = await SendLockedAsync(id, cancellation);

        await transaction.CommitAsync(CancellationToken.None);

        return outcome;
    }

    private Task<bool> TryLockAsync(CancellationToken cancellation)
    {
        return db.Database.SqlQuery<bool>($"select pg_try_advisory_xact_lock(hashtextextended({SendLock}, 0)) as \"Value\"").SingleAsync(cancellation);
    }

    private async Task<Outcome<MailServerCheck>> SendLockedAsync(Guid id, CancellationToken cancellation)
    {
        var draft = await db.Set<SentProblemReport>().Include(report => report.Files).SingleOrDefaultAsync(report => report.Id == id, cancellation);

        if (draft is null)
            return Refused(Problem.NotFound($"There is no problem report {id}: unsent drafts are removed after a day."));

        var problem = await ProblemOfAsync(draft, cancellation);

        if (problem is not null)
            return Refused(problem);

        var route = await routes.CurrentAsync(cancellation);

        if (!route.Ok)
            return Refused(route.Problem);

        return await DeliverAsync(draft, route.Value);
    }

    private async Task<Problem?> ProblemOfAsync(SentProblemReport draft, CancellationToken cancellation)
    {
        if (draft.Status == SentProblemReport.SentStatus)
            return Problem.Conflict("This report was already sent.");

        if (IsPastSendWindow(draft))
            return Problem.Conflict($"This draft is older than {ProblemReportLimits.SendWindow.TotalHours} hour: compose the report again.");

        var isCapReached = await SentTodayAsync(cancellation) >= ProblemReportLimits.MaxSentPerDay;

        return isCapReached ? Problem.Conflict($"{ProblemReportLimits.MaxSentPerDay} reports were already sent today (UTC): try again tomorrow.") : null;
    }

    private bool IsPastSendWindow(SentProblemReport draft) => Now - draft.CreatedAt > ProblemReportLimits.SendWindow;

    private Task<int> SentTodayAsync(CancellationToken cancellation)
    {
        var startOfDay = Now.Date;

        return db.Set<SentProblemReport>().CountAsync(report => report.Status == SentProblemReport.SentStatus && report.SentAt >= startOfDay, cancellation);
    }

    // Not the request's token from here on: a caller who leaves mid-send must not leave a delivered mail as a draft.
    private async Task<Outcome<MailServerCheck>> DeliverAsync(SentProblemReport draft, ProblemReportRoute route)
    {
        var sent = await sends.SendAsync(route.From, ProblemReportMail.Of(draft, route.To), CancellationToken.None);

        if (!sent.Ok)
            return sent;

        Record(draft, sent.Value);
        await db.SaveChangesAsync(CancellationToken.None);

        return sent;
    }

    private void Record(SentProblemReport draft, MailServerCheck check)
    {
        if (!check.Ok)
        {
            draft.Error = check.Detail;
        }
        else
        {
            draft.Status = SentProblemReport.SentStatus;
            draft.SentAt = Now;
            draft.Error = null;
        }
    }

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private static Outcome<MailServerCheck> Refused(Problem problem) => Outcome<MailServerCheck>.Failure(problem);
}
