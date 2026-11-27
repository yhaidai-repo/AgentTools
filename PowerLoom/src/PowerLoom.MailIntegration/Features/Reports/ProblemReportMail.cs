using System.Text;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Reports;

// The mail a stored report goes out as. The preview and the send both take it from here, so what the user saw is what
// leaves.
public static class ProblemReportMail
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

    private static string SubjectOf(SentProblemReport report) => $"[PowerLoom report] {report.Title} ({ReferenceOf(report.Id)})";

    private static List<OutgoingFile> FilesOf(SentProblemReport report)
    {
        var attached = report.Files.OrderBy(file => file.Name, StringComparer.Ordinal).ThenBy(file => file.Id);
        var json = new OutgoingFile(JsonFileName, "application/json", Encoding.UTF8.GetBytes(report.ReportJson));

        return attached.Select(file => new OutgoingFile(file.Name, file.MediaType, file.Content)).Append(json).ToList();
    }
}
