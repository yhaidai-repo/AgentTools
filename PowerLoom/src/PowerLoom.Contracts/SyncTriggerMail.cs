namespace PowerLoom.Contracts;

// The mail a New mail event is for: where it is (`MailboxId`, `MessageId`: the keys of the stored copy, `mail_message`) and what the
// flow's first task says about it. `Dmarc`: the DMARC verdict of the receiving server's Authentication-Results header (pass, fail, none;
// unknown when the header is missing). The From address can be spoofed; this is the only evidence PowerLoom has.
public sealed record SyncTriggerMail(string MailboxId, string MessageId, string Subject, string From, DateTime? ReceivedAt, string Dmarc = "unknown");
