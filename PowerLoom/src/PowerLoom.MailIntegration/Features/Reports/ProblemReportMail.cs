using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.Persistence.Entities;
using System.Text;
using System.Text.RegularExpressions;

namespace PowerLoom.MailIntegration.Features.Reports;

// The mail a stored report goes out as. The preview and the send both take it from here, so what the user saw is what
// leaves.
public static partial class ProblemReportMail
{
    public const string JsonFileName = "report.json";

    // Marks the mail for the receiving PowerLoom.
    public const string MarkerHeader = "X-PowerLoom-Report";

    public static OutgoingMail Of(SentProblemReport report, string to)
    {
        var headers = new Dictionary<string, string> { [MarkerHeader] = "1" };

        return new OutgoingMail(to, SubjectOf(report), report.MailText, FilesOf(report), headers);
    }

    public static string ReferenceOf(Guid reportId) => $"PR-{reportId.ToString("N")[..8]}";

    // The report's reference in a received report mail's subject (SubjectOf, also under a reply or forward prefix); null for another mail.
    public static string? ReferenceIn(string subject)
    {
        var match = ReportSubject().Match(subject);

        return match.Success ? $"PR-{match.Groups["id"].Value.ToLowerInvariant()}" : null;
    }

    private static string SubjectOf(SentProblemReport report) => $"[PowerLoom report] {report.Title} ({ReferenceOf(report.Id)})";

    private static List<OutgoingFile> FilesOf(SentProblemReport report)
    {
        var attached = report.Files.OrderBy(file => file.Name, StringComparer.Ordinal).ThenBy(file => file.Id);
        var json = new OutgoingFile(JsonFileName, "application/json", Encoding.UTF8.GetBytes(report.ReportJson));

        return attached.Select(file => new OutgoingFile(file.Name, file.MediaType, file.Content)).Append(json).ToList();
    }

    [GeneratedRegex(@"\[PowerLoom report\].*\(PR-(?<id>[0-9a-f]{8})\)\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex ReportSubject();
}
