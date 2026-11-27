namespace PowerLoom.MailIntegration.Features.Connection.Models;

// A mailbox to connect or change (`Id` null = a new one). `Kind`: gmail, microsoft365 or imap. `Folder`: the one folder (Gmail: label) to read, empty = the
// Inbox. The IMAP fields apply to imap only; an empty password keeps the saved one; TLS is on (port 993) or STARTTLS, never plain text.
// `LinkJobSubjects`: the subjects (contains, any case) of the mails whose ADO work item links the link job follows; left out, the mailbox keeps
// its own (a new one gets "Backlog Refinement" and "Sprint Planning"), an empty list turns the link job off. Changing the IMAP host, port or user
// needs the app password again (the saved one is never sent to another server). `DmarcAuthservId` (IMAP): the authserv-id the server writes
// into Authentication-Results, so its DMARC verdict is trusted; empty = the verdict of the mailbox is always none. `SmtpHost` (IMAP): the SMTP server PowerLoom's
// own mail goes through, signed in with the IMAP user and app password: empty = the mailbox doesn't send, left out = the saved one stays; `SmtpPort`
// defaults to 465; `SmtpSecurity`: tls or starttls. A changed SMTP host needs the app password again. Gmail and Microsoft 365 sign in afterwards (authorize).
public sealed record SaveMailboxRequest(string? Id, string Name, string Kind, bool Enabled, string? Folder, string? ImapHost, int? ImapPort, bool? ImapSsl, string? ImapUser, string? ImapPassword, IReadOnlyList<string>? LinkJobSubjects = null, string? DmarcAuthservId = null, string? SmtpHost = null, int? SmtpPort = null, string? SmtpSecurity = null);
