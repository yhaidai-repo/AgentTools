using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox;

// Whether a mail a flow's report desk node received is a report PowerLoom may act on. Checked in this order: marked as a
// report, a valid report.json, acceptable files, a report not received before, room under the sender's daily cap. The first
// failure is the refusal's reason. That the sender is trusted and verified is not checked here: the mail trigger fires for no
// other mail (MailHandling).
public sealed class ReportMailCheck(ReceivedReportRecords records, ReportSenderCap senderCap)
{
    public async Task<Outcome<AcceptedReport>> CheckAsync(MimeMessage message, string sender, CancellationToken cancellation)
    {
        if (!IsMarked(message))
            return Refused($"Not a report: the mail has no {ProblemReportMail.MarkerHeader}: 1 header.");

        var parts = await ReportMailAttachments.PartsOfAsync(message, cancellation);

        if (!parts.Ok)
            return Refused(parts.Problem.Detail);

        return await ReportOfAsync(sender, parts.Value, cancellation);
    }

    private static bool IsMarked(MimeMessage message)
    {
        return message.Headers[ProblemReportMail.MarkerHeader]?.Trim() == "1";
    }

    private async Task<Outcome<AcceptedReport>> ReportOfAsync(string sender, ReportMailParts parts, CancellationToken cancellation)
    {
        var document = ReceivedReportJson.Parse(parts.ReportJson);

        if (!document.Ok)
            return Refused(document.Problem.Detail);

        var files = ProblemReportFileRules.FilesOf(parts.Files);

        if (!files.Ok)
            return Refused(files.Problem.Detail);

        if (await records.IsReceivedAsync(document.Value.ReportId, cancellation))
            return Refused($"Duplicate: report {document.Value.ReportId} was received before.");

        var capProblem = await senderCap.ProblemAsync(sender, cancellation);

        if (capProblem is not null)
            return Refused(capProblem);

        return Outcome<AcceptedReport>.Success(new AcceptedReport(sender, document.Value, files.Value.Select(ReceivedFileOf).ToList()));
    }

    private static ReceivedProblemReportFile ReceivedFileOf(SentProblemReportFile file)
    {
        return new ReceivedProblemReportFile { Id = Guid.CreateVersion7(), Name = file.Name, MediaType = file.MediaType, Content = file.Content };
    }

    private static Outcome<AcceptedReport> Refused(string reason) => Outcome<AcceptedReport>.Failure(Problem.Invalid(reason));
}
