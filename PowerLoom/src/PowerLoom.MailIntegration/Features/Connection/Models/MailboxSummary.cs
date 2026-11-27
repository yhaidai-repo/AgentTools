namespace PowerLoom.MailIntegration.Features.Connection.Models;

// A connected mailbox as the page sees it: never a token or a password, only whether they are set; and how its last sync went.
// `Parked`: the mails given up after their attempts (all runs), which the sync no longer tries.
public sealed record MailboxSummary(
    string Id,
    string Name,
    string Kind,
    bool Enabled,
    string Folder,
    string Account,
    bool IsConnected,
    string ImapHost,
    int ImapPort,
    bool ImapSsl,
    string ImapUser,
    bool HasImapPassword,
    string SmtpHost,
    int SmtpPort,
    string SmtpSecurity,
    bool CanSend,
    IReadOnlyList<string> LinkJobSubjects,
    string DmarcAuthservId,
    DateTime? LastRunAt,
    string? LastError,
    int LastHandled,
    int LastFailed,
    int Parked);
