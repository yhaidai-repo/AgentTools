namespace PowerLoom.MailIntegration.Settings;

// The limits of the received problem reports (PROBLEM_REPORT_MAX_PER_SENDER_PER_DAY and PROBLEM_REPORT_MAX_REMOVED_PER_CLEANUP
// in .env).
public sealed class ReportReceivingOptions
{
    public const string Section = "ProblemReports";

    // Reports taken from one sender per UTC day; more are refused.
    public int MaxReceivedPerSenderPerDay { get; set; } = 20;

    // Reports one cleanup run removes at most; the next run goes on.
    public int MaxRemovedPerCleanup { get; set; } = 200;
}
