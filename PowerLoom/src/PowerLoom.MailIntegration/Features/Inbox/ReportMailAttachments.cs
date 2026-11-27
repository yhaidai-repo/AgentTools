using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.MailIntegration.Features.Inbox.Models;
using PowerLoom.MailIntegration.Features.Reports;

namespace PowerLoom.MailIntegration.Features.Inbox;

// Splits a report mail's attachments into its one report.json and the files that came with it.
public static class ReportMailAttachments
{
    public static async Task<Outcome<ReportMailParts>> PartsOfAsync(MimeMessage message, CancellationToken cancellation)
    {
        var attachments = message.Attachments.ToList();

        if (attachments.Any(attachment => attachment is not MimePart))
            return Refused("An attachment isn't a plain file (a forwarded mail or a nested part).");

        var parts = attachments.Cast<MimePart>().ToList();
        var reportFiles = parts.Where(IsReportJson).ToList();

        if (reportFiles is not [var reportFile])
            return Refused($"The mail must carry exactly one {ProblemReportMail.JsonFileName}; it has {reportFiles.Count}.");

        var json = await BytesOfAsync(reportFile, cancellation);
        var files = new List<UploadedFile>();

        foreach (var part in parts.Where(part => !IsReportJson(part)))
            files.Add(new UploadedFile(part.FileName ?? "", part.ContentType.MimeType, await BytesOfAsync(part, cancellation)));

        return Outcome<ReportMailParts>.Success(new ReportMailParts(json, files));
    }

    private static bool IsReportJson(MimePart part)
    {
        return string.Equals(part.FileName, ProblemReportMail.JsonFileName, StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<byte[]> BytesOfAsync(MimePart part, CancellationToken cancellation)
    {
        using var stream = new MemoryStream();

        if (part.Content is not null)
            await part.Content.DecodeToAsync(stream, cancellation);

        return stream.ToArray();
    }

    private static Outcome<ReportMailParts> Refused(string reason) => Outcome<ReportMailParts>.Failure(Problem.Invalid(reason));
}
