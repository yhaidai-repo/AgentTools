using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// What each record type needs before anything is written. The record services check the rest (e.g. the fault).
public static class ReportApprovalRules
{
    private static readonly Regex RecordId = new(@"^(KI|OQ|WWW)-[0-9]+\z");

    public static Problem? ProblemOf(ReportProposal? record)
    {
        if (record is null || !ReportRecordTypes.All.Contains(record.Type))
            return Problem.Invalid($"record.type is one of {string.Join(", ", ReportRecordTypes.All)}.");

        var missing = record.Type switch
        {
            ReportRecordTypes.Issue or ReportRecordTypes.Question => RegisterProblem(record),
            ReportRecordTypes.Www => WwwProblem(record),
            ReportRecordTypes.Duplicate => DuplicateProblem(record),
            _ => null,
        };

        return missing is null ? null : Problem.Invalid(missing);
    }

    private static string? RegisterProblem(ReportProposal record)
    {
        var isComplete = IsOneLine(record.Title) && !string.IsNullOrWhiteSpace(record.Text);

        return isComplete ? null : $"A record of type {record.Type} needs a one-line title and a text.";
    }

    // The title is a heading in www-log.md: a line break would start text of its own.
    private static string? WwwProblem(ReportProposal record)
    {
        var isComplete = IsOneLine(record.Title) && !string.IsNullOrWhiteSpace(record.Planned) && !string.IsNullOrWhiteSpace(record.Happened);

        return isComplete ? null : "A www record needs a one-line title, planned and happened.";
    }

    private static string? DuplicateProblem(ReportProposal record)
    {
        var isRecordId = RecordId.IsMatch(record.DuplicateOf?.Trim() ?? "");

        return isRecordId ? null : "A duplicate needs duplicateOf: the id of the record it repeats (KI-n, OQ-n or WWW-n), e.g. KI-012.";
    }

    private static bool IsOneLine(string? value)
    {
        return !string.IsNullOrWhiteSpace(value) && !value.Trim().Any(char.IsControl);
    }
}
