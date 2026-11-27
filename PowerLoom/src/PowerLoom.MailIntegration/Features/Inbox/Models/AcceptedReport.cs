using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox.Models;

// A report mail that passed every check: its verified sender, its report.json and its files.
public sealed record AcceptedReport(string Sender, ProblemReportDocument Document, List<ReceivedProblemReportFile> Files);
