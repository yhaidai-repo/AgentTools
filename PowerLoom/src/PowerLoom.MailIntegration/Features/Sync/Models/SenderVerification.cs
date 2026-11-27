namespace PowerLoom.MailIntegration.Features.Sync.Models;

// Whether the mailbox's own provider verified that a mail comes from its From domain (DmarcVerdict.VerifySender), and why, for the log.
public sealed record SenderVerification(bool Verified, string Reason);
