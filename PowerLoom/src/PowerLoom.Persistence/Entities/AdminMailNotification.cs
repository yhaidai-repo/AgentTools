namespace PowerLoom.Persistence.Entities;

// A mail from the admin address (the report address) a mailbox received, kept as a notice every app shows until it is dismissed. Once
// per vault, mailbox and provider message id. It holds no body: `InternetMessageId` (the Message-ID header) and `InboxKind` are what the
// Open inbox link needs, `InboxKind` as the mailbox was when the mail came (InboxKinds).
public sealed class AdminMailNotification
{
    public long Id { get; set; }

    public string Vault { get; set; } = null!;

    public string MailboxId { get; set; } = null!;

    // The provider's own id (Gmail id, Graph id, IMAP UIDVALIDITY:UID).
    public string MessageId { get; set; } = null!;

    // The Message-ID header, without angle brackets; empty when the mail has none.
    public string InternetMessageId { get; set; } = "";

    public string Sender { get; set; } = null!;

    public string Subject { get; set; } = null!;

    public DateTime ReceivedAt { get; set; }

    public string InboxKind { get; set; } = null!;

    public bool Seen { get; set; }

    public DateTime CreatedAt { get; set; }
}
