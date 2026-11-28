namespace PowerLoom.MailIntegration.Settings;

// The vault's one link job: ADO work item links in a mail sync those PBIs and raise New PBI, only for the mails of one chosen mailbox whose
// subject contains one of these, case-insensitive. Apart from the New mail filters of the flows. Without the limit, every Azure DevOps
// notification mail would raise New PBI.
public sealed class LinkJob
{
    // What the old Outlook exporter took.
    public static readonly string[] DefaultSubjects = ["Backlog Refinement", "Sprint Planning"];

    // Null = off. A removed mailbox's id stays, so the page can say why no mail is read.
    public string? MailboxId { get; set; }

    // A stored "subjects": null reads as none.
    public List<string> Subjects { get; set => field = value ?? []; } = [.. DefaultSubjects];

    public bool Reads(string mailboxId, string subject) => mailboxId == MailboxId && SubjectIsListed(subject);

    public bool SubjectIsListed(string subject)
    {
        return Subjects.Any(listed => !string.IsNullOrWhiteSpace(listed) && subject.Contains(listed.Trim(), StringComparison.OrdinalIgnoreCase));
    }
}
