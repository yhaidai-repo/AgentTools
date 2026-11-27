namespace PowerLoom.MailIntegration.Settings;

// The author's address problem reports go to (PROBLEM_REPORT_ADDRESS in .env): the only place reports go, and always a
// trusted address. Empty = no reports can be sent.
public sealed class ReportAddressOptions
{
    public const string Section = "ProblemReports";

    public string Address { get; set; } = "";

    public bool IsConfigured => MailAddresses.IsBare(Address);
}
