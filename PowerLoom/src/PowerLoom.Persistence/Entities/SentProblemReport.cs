namespace PowerLoom.Persistence.Entities;

// A problem report a chat composed: a draft until its mail went to the report address, then the record of what was sent.
public sealed class SentProblemReport
{
    public const string DraftStatus = "draft";
    public const string SentStatus = "sent";

    public Guid Id { get; set; }

    public string Vault { get; set; } = null!;

    public string Actor { get; set; } = null!;

    public string Title { get; set; } = null!;

    // The report.json attached to the mail (jsonb).
    public string ReportJson { get; set; } = null!;

    public string MailText { get; set; } = null!;

    public string Status { get; set; } = DraftStatus;

    public DateTime CreatedAt { get; set; }

    public DateTime? SentAt { get; set; }

    // Why the latest attempt to send failed.
    public string? Error { get; set; }

    public List<SentProblemReportFile> Files { get; set; } = [];
}
