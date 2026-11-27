namespace PowerLoom.MailIntegration.Features.Reports.Models;

// The PowerLoom build a report comes from, added by the backend so a chat can't claim another one.
public sealed record ProblemReportBuild(string Migration, DateTime BuiltAt);
