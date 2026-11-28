using System;

namespace PowerLoom.Persistence.Entities;

// A mail the mail sync has seen in a connected mailbox, once per mailbox and message id (plan AD): `Status` says what became of it
// (MailStatuses). `Eml` holds the raw mail only while a New mail event may still need it (a flow's filter matched), so the flow's
// task can attach it; the mail sync's cleanup drops the row after the retention. A mail gets one reply, whichever of its tasks asks:
// `ReplyClaimedAt` is set before it is sent, `ReplySentAt` once the server took it.
public partial class MailMessage
{
    public long Id { get; set; }

    public string Vault { get; set; } = null!;

    public string MailboxId { get; set; } = null!;

    // The provider's own id (Gmail id, Graph id, IMAP UIDVALIDITY:UID), never the sender-controlled Message-ID header.
    public string MessageId { get; set; } = null!;

    // What the provider needs to fetch the mail again when an attempt failed.
    public string FetchKey { get; set; } = null!;

    public long? SizeBytes { get; set; }

    public string Subject { get; set; } = null!;

    public string Sender { get; set; } = null!;

    public DateTime ReceivedAt { get; set; }

    public string Status { get; set; } = null!;

    public int Attempts { get; set; }

    public string? Error { get; set; }

    public byte[]? Eml { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? ReplyClaimedAt { get; set; }

    public DateTime? ReplySentAt { get; set; }

    public virtual Vault VaultNavigation { get; set; } = null!;
}
