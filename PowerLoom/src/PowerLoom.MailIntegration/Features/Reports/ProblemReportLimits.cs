namespace PowerLoom.MailIntegration.Features.Reports;

// How much a report holds and how often one goes out (user decision 2026-11-27).
public static class ProblemReportLimits
{
    public const int MaxNameLength = 100;
    public const int MaxTitleLength = 120;
    public const int MaxComponentLength = 60;
    public const int MaxTextLength = 4000;
    public const int MaxSteps = 20;
    public const int MaxStepLength = 500;
    public const int MaxWorkaroundLength = 2000;
    // Room for the reported runs' traces, tool calls and logs (user request 2026-12-02); the MCP side fits them within it.
    public const int MaxDiagnosticsBytes = 512 * 1024;
    public const int MaxFiles = 5;
    public const int MaxFileNameLength = 120;
    public const int MaxSentPerDay = 5;

    // A draft can be sent only while the chat that showed it is likely still looking at it.
    public static readonly TimeSpan SendWindow = TimeSpan.FromHours(1);

    public static readonly TimeSpan DraftKept = TimeSpan.FromHours(24);
}
