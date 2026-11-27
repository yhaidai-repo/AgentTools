using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Reports.Models;

// Where a report goes and the mailbox it goes from.
public sealed record ProblemReportRoute(string To, MailboxConnection From);
