using System.Text.Json.Serialization;

namespace PowerLoom.MailIntegration.Settings;

// One connected mailbox of a vault. Gmail and Microsoft 365 sign in with OAuth (read-only mail scope) and keep a refresh token; IMAP keeps the
// host, port, user and app password. Secrets are never shown again (MailSummary says only whether they are set).
public sealed class MailboxConnection
{
    // What the old Outlook exporter took: the link job reads only mails whose subject contains one of these.
    public static readonly string[] DefaultLinkJobSubjects = ["Backlog Refinement", "Sprint Planning"];

    public string Id { get; set; } = "";

    public string Name { get; set; } = "";

    public string Kind { get; set; } = MailboxKinds.Imap;

    // Off: the mailbox stays connected but the sync skips it.
    public bool Enabled { get; set; } = true;

    // The one folder (Gmail: label) to read; empty = the Inbox (user decision 2026-11-12).
    public string Folder { get; set; } = "";

    // The link job (ADO work item links in a mail sync those PBIs and raise New PBI) runs only for a mail whose subject contains one of these,
    // case-insensitive. Empty = the link job is off for this mailbox. Apart from the New mail filters of the flows.
    public List<string> LinkJobSubjects { get; set; } = [.. DefaultLinkJobSubjects];

    // The signed-in account's address, as the page shows it.
    public string Account { get; set; } = "";

    // OAuth kinds: from the sign-in, traded for short-lived access tokens. Never shown.
    public string RefreshToken { get; set; } = "";

    // IMAP only: the authserv-id the server writes into its Authentication-Results header (what the DMARC verdict needs to trust a header);
    // empty = the verdict of this mailbox is always none.
    public string DmarcAuthservId { get; set; } = "";

    public string ImapHost { get; set; } = "";

    public int ImapPort { get; set; } = 993;

    // TLS from the first byte (port 993). Off: STARTTLS, which must succeed. There is no plain-text option.
    public bool ImapSsl { get; set; } = true;

    public string ImapUser { get; set; } = "";

    // An app password, never the account's own. Never shown.
    public string ImapPassword { get; set; } = "";

    // IMAP only: the SMTP server PowerLoom's own mail goes through, signed in with the IMAP user and app password. Empty host = this mailbox
    // doesn't send.
    public string SmtpHost { get; set; } = "";

    public int SmtpPort { get; set; } = SmtpSecurities.DefaultPort;

    // SmtpSecurities.Tls (port 465) or StartTls (port 587), never plain text.
    public string SmtpSecurity { get; set; } = SmtpSecurities.Tls;

    public bool IsConnected => MailboxKinds.IsOAuth(Kind) ? RefreshToken.Length > 0 : ImapHost.Length > 0 && ImapUser.Length > 0 && ImapPassword.Length > 0;

    // Whether PowerLoom's own mail can go from this mailbox: IMAP with an SMTP host set (Gmail "Allow sending" is not built yet).
    public bool CanSend() => Kind == MailboxKinds.Imap && IsConnected && SmtpHost.Length > 0;

    // What the sync's cursor belongs to: a changed kind, account, server or folder starts the mailbox over, as on its first run.
    [JsonIgnore]
    public string SyncIdentity => $"{Kind}|{Folder.Trim()}|{Account}|{ImapHost}:{ImapPort}|{ImapUser}";
}
