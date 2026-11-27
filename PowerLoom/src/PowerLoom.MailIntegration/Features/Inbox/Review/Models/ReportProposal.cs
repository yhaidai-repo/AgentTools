namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// What to record for a report: the report desk's proposal (the `proposal` column), and the record the author approves.
// Which fields count depends on the type (ReportRecordTypes).
public sealed record ReportProposal(
    string Type,
    string? Title = null,
    string? Text = null,
    string[]? Default = null,
    string[]? Options = null,
    string? Fault = null,
    string? Planned = null,
    string? Happened = null,
    string? DuplicateOf = null,
    string? Reason = null);
