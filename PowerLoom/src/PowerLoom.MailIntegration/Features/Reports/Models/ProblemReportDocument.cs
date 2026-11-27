namespace PowerLoom.MailIntegration.Features.Reports.Models;

// report.json: what the receiving PowerLoom reads.
public sealed record ProblemReportDocument(int SchemaVersion, Guid ReportId, ProblemReportBuild Build, ProblemReportContent Report);
