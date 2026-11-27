using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Reports.Models;

namespace PowerLoom.MailIntegration.Features.Inbox;

// Reads a received report.json as strictly as a chat's report is read when it is sent (B1's records and rules).
public static class ReceivedReportJson
{
    public const int SchemaVersion = 1;

    public static Outcome<ProblemReportDocument> Parse(byte[] json)
    {
        var parsed = Deserialize(json);

        if (!parsed.Ok)
            return parsed;

        var problem = DocumentProblem(parsed.Value) ?? ContentProblem(parsed.Value.Report) ?? StorableProblem(parsed.Value);

        return problem is null ? parsed : Refused(problem);
    }

    private static Outcome<ProblemReportDocument> Deserialize(byte[] json)
    {
        try
        {
            var document = JsonSerializer.Deserialize<ProblemReportDocument>(json, ProblemReportJson.Options);

            return document is null ? Refused($"{ProblemReportMail.JsonFileName} must be a JSON object.") : Outcome<ProblemReportDocument>.Success(document);
        }
        catch (JsonException error)
        {
            return Refused($"{ProblemReportMail.JsonFileName} isn't valid: {error.Message}");
        }
    }

    private static string? DocumentProblem(ProblemReportDocument document)
    {
        if (document.SchemaVersion != SchemaVersion)
            return $"{ProblemReportMail.JsonFileName} has schema version {document.SchemaVersion}; this PowerLoom reads version {SchemaVersion}.";

        if (document.ReportId == Guid.Empty)
            return $"{ProblemReportMail.JsonFileName} has no reportId.";

        var migration = document.Build.Migration;
        var isMigrationLine = migration.Length is > 0 and <= ProblemReportLimits.MaxNameLength && !migration.Any(char.IsControl);

        return isMigrationLine ? null : $"build.migration must be one line of at most {ProblemReportLimits.MaxNameLength} characters.";
    }

    // The sender's PowerLoom checked the same rules; a mail that breaks them was not made by it.
    private static string? ContentProblem(ProblemReportContent report)
    {
        var content = ProblemReportRules.ContentOf(JsonSerializer.Serialize(report, ProblemReportJson.Options));

        return content.Ok ? null : $"{ProblemReportMail.JsonFileName}: {content.Problem.Detail}";
    }

    private static string? StorableProblem(ProblemReportDocument document)
    {
        using var stored = JsonSerializer.SerializeToDocument(document, ProblemReportJson.Options);

        return StorableJson.IsStorable(stored.RootElement) ? null : $"{ProblemReportMail.JsonFileName} holds a value that can't be stored.";
    }

    private static Outcome<ProblemReportDocument> Refused(string reason) => Outcome<ProblemReportDocument>.Failure(Problem.Invalid(reason));
}
