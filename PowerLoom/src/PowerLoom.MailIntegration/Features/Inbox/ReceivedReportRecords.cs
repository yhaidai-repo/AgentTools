using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.MailIntegration.Features.Inbox.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox;

// The received_problem_report rows: every report mail a flow received is recorded once, whatever came of it.
public sealed class ReceivedReportRecords(PowerLoomDbContext db)
{
    // The key a mail without a Message-Id header is stored under: there is nothing to thread a reply under.
    public const string NoMessageIdPrefix = "no-message-id:";

    private const int MaxSenderLength = 320;
    private const int MaxSubjectLength = 300;
    private const int MaxMessageIdLength = 998;
    private const int MaxReasonLength = 1000;

    public Task<bool> IsMessageKnownAsync(string messageId, CancellationToken cancellation)
    {
        var key = StoredLine(messageId, MaxMessageIdLength);

        return db.Set<ReceivedProblemReport>().AnyAsync(report => report.MessageId == key, cancellation);
    }

    public Task<bool> IsReceivedAsync(Guid reportId, CancellationToken cancellation)
    {
        return db.Set<ReceivedProblemReport>().AnyAsync(report => report.Id == reportId, cancellation);
    }

    public async Task<Guid> RefuseAsync(ReceivedMail mail, string reason, CancellationToken cancellation)
    {
        var row = RowOf(mail, Guid.CreateVersion7());

        row.Status = ReceivedProblemReport.RefusedStatus;
        row.Reason = StoredLine(reason, MaxReasonLength);
        db.Add(row);

        await db.SaveChangesAsync(cancellation);

        return row.Id;
    }

    public async Task<Guid> ReceiveAsync(ReceivedMail mail, AcceptedReport report, CancellationToken cancellation)
    {
        var row = RowOf(mail, report.Document.ReportId);

        row.Status = ReceivedProblemReport.ReceivedStatus;
        row.ReportJson = JsonSerializer.Serialize(report.Document, ProblemReportJson.Options);
        row.Files = report.Files;
        db.Add(row);

        await db.SaveChangesAsync(cancellation);

        return row.Id;
    }

    public Task<int> LinkTaskAsync(Guid id, string taskId, CancellationToken cancellation)
    {
        return db.Set<ReceivedProblemReport>().Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.TaskId, taskId), cancellation);
    }

    private static ReceivedProblemReport RowOf(ReceivedMail mail, Guid id)
    {
        return new ReceivedProblemReport
        {
            Id = id,
            MessageId = StoredLine(mail.MessageId, MaxMessageIdLength),
            Sender = StoredLine(mail.Sender, MaxSenderLength),
            Subject = StoredLine(mail.Subject, MaxSubjectLength),
            ReceivedAt = mail.ReceivedAt,
        };
    }

    // A header is the sender's text: Postgres refuses a NUL in text, and a long one is cut.
    private static string StoredLine(string value, int maxLength)
    {
        var line = value.Replace("\0", "");

        return line.Length <= maxLength ? line : line[..maxLength];
    }
}
