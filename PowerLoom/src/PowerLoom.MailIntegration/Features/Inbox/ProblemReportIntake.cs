using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.MailIntegration.Features.Inbox.Models;

namespace PowerLoom.MailIntegration.Features.Inbox;

// The report desk node's mail task (task kind `problem-report`): the kept .eml is checked as a problem report. A report that passes is
// stored as a received report and becomes the task's description, fenced as the reporter's text. Any other mail is stored as refused and
// its task cancelled with the reason, so no agent runs on it (MailTaskRefusals).
public sealed class ProblemReportIntake(ReportMailCheck check, ReceivedReportRecords records) : IMailTaskIntake
{
    public const string TaskKind = "problem-report";

    public const string ReportIdKey = "reportId";

    private const string StoredMeanwhile = "Duplicate: this report or mail was received before.";

    public string Kind => TaskKind;

    // The reporter's files are shown to the author only, and a task's files are an agent's to read.
    public bool CopiesMailFiles => false;

    public async Task<MailTaskIntake> ReceiveAsync(string vault, SyncTriggerMail mail, MailTaskFiles files, CancellationToken cancellation)
    {
        var message = MessageOf(files.Eml);
        var received = ReceivedMailOf(mail, message);

        if (await records.IsMessageKnownAsync(received.MessageId, cancellation))
            return Refused(string.Empty, "Duplicate: this mail was received before.");

        var checkedReport = await CheckAsync(message, cancellation);

        if (!checkedReport.Ok)
            return await RefuseAsync(received, checkedReport.Problem.Detail, cancellation);

        return await AcceptAsync(received, checkedReport.Value, cancellation);
    }

    public async Task LinkAsync(string recordKey, string taskId, CancellationToken cancellation)
    {
        if (Guid.TryParse(recordKey, out var id))
            await records.LinkTaskAsync(id, taskId, cancellation);
    }

    private Task<Outcome<AcceptedReport>> CheckAsync(MimeMessage? message, CancellationToken cancellation)
    {
        if (message is null)
            return Task.FromResult(Outcome<AcceptedReport>.Failure(Problem.Invalid("The stored copy of the mail is gone.")));

        if (message.From is not [MailboxAddress sender])
            return Task.FromResult(Outcome<AcceptedReport>.Failure(Problem.Invalid("The From header must hold exactly one address.")));

        return check.CheckAsync(message, sender.Address.ToLowerInvariant(), cancellation);
    }

    private async Task<MailTaskIntake> AcceptAsync(ReceivedMail mail, AcceptedReport report, CancellationToken cancellation)
    {
        var id = await records.ReceiveAsync(mail, report, cancellation);

        if (id is null)
            return await RefuseAsync(mail, StoredMeanwhile, cancellation);

        var data = new Dictionary<string, object?> { [ReportIdKey] = report.Document.ReportId };

        return new MailTaskIntake(ReportDeskTaskText.TitleOf(report), ReportDeskTaskText.DescriptionOf(report, mail.ReceivedAt), data, null, id.Value.ToString());
    }

    private async Task<MailTaskIntake> RefuseAsync(ReceivedMail mail, string reason, CancellationToken cancellation)
    {
        var id = await records.RefuseAsync(mail, ReportDeskTaskText.RefusalOf(reason), cancellation);

        return Refused(id?.ToString() ?? string.Empty, reason);
    }

    private static MailTaskIntake Refused(string recordKey, string reason)
    {
        var line = ReportDeskTaskText.RefusalOf(reason);
        var data = new Dictionary<string, object?> { [MailTaskRefusals.DataKey] = line };

        return new MailTaskIntake(ReportDeskTaskText.RefusedTitle, ReportDeskTaskText.RefusedDescriptionOf(line), data, line, recordKey);
    }

    private static MimeMessage? MessageOf(byte[]? eml)
    {
        if (eml is not { Length: > 0 })
            return null;

        using var stream = new MemoryStream(eml);

        return MimeMessage.Load(stream);
    }

    // The mail's own headers; a mail without a Message-Id is stored under a made-up key.
    private static ReceivedMail ReceivedMailOf(SyncTriggerMail mail, MimeMessage? message)
    {
        var messageId = string.IsNullOrWhiteSpace(message?.MessageId) ? $"{ReceivedReportRecords.NoMessageIdPrefix}{mail.MailboxId}:{mail.MessageId}" : message.MessageId;
        var sender = message?.From is [MailboxAddress address] ? address.Address.ToLowerInvariant() : mail.From;

        return new ReceivedMail(messageId, sender, message?.Subject ?? mail.Subject, mail.ReceivedAt ?? DateTime.UtcNow);
    }
}
