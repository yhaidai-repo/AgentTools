namespace PowerLoom.Persistence.Entities;

// A report mail a flow's Report desk node received: refused (its task is blocked with the reason and never given to an agent), or
// received and on its way through the report desk to the author's approval and reply.
public sealed class ReceivedProblemReport
{
    public const string RefusedStatus = "refused";
    public const string ReceivedStatus = "received";
    public const string ProposedStatus = "proposed";
    public const string ApprovingStatus = "approving";
    public const string ApprovedStatus = "approved";
    public const string DismissedStatus = "dismissed";

    // The report's own reportId when it was valid and new, otherwise a fresh id.
    public Guid Id { get; set; }

    // The mail's Message-Id header: a mail is received once, whatever came of it.
    public string MessageId { get; set; } = null!;

    public string Sender { get; set; } = null!;

    public string Subject { get; set; } = null!;

    public DateTime ReceivedAt { get; set; }

    public string Status { get; set; } = ReceivedStatus;

    // Why the mail was refused.
    public string? Reason { get; set; }

    // The report.json of an accepted mail (jsonb).
    public string? ReportJson { get; set; }

    // The flow's report desk task for this mail.
    public string? TaskId { get; set; }

    // What the report desk agent proposes to record (jsonb).
    public string? Proposal { get; set; }

    public string? ReplyText { get; set; }

    // When the approval at work claimed the report; set only while approving.
    public DateTime? ApprovingAt { get; set; }

    // When the reply send at work claimed the report; set only while a reply is being sent.
    public DateTime? ReplySendingAt { get; set; }

    public DateTime? DismissedAt { get; set; }

    // Set by an approval without a reply: none is due.
    public DateTime? ReplySkippedAt { get; set; }

    // The record the author approved.
    public string? RecordRef { get; set; }

    public DateTime? RepliedAt { get; set; }

    public DateTime CreatedAt { get; set; }

    public List<ReceivedProblemReportFile> Files { get; set; } = [];
}
