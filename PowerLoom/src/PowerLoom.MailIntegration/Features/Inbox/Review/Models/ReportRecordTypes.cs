namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// What can become of a report, as the report desk proposes it and the author approves it.
public static class ReportRecordTypes
{
    public const string Issue = "issue";
    public const string Question = "question";
    public const string Www = "www";
    public const string Duplicate = "duplicate";
    public const string None = "none";

    public static IReadOnlyList<string> All { get; } = [Issue, Question, Www, Duplicate, None];
}
