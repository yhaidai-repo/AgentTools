using MailKit;
using MailKit.Net.Imap;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client.Imap;

// The real IMAP connection, with MailKit: TLS on connect (port 993) or STARTTLS that must succeed (ImapSecurity), the app password, and the
// folder opened read-only, so nothing is ever marked read, moved or deleted.
public sealed class MailKitImapSessions : IImapSessions
{
    public async Task<IImapSession> OpenAsync(MailboxConnection mailbox, CancellationToken cancellation)
    {
        var client = new ImapClient();

        try
        {
            await client.ConnectAsync(mailbox.ImapHost, mailbox.ImapPort, ImapSecurity.For(mailbox), cancellation);
            await client.AuthenticateAsync(mailbox.ImapUser, mailbox.ImapPassword, cancellation);

            var folder = await FolderAsync(client, mailbox.Folder, cancellation);

            await folder.OpenAsync(FolderAccess.ReadOnly, cancellation);

            return new MailKitImapSession(client, folder);
        }
        catch (Exception error) when (error is not OperationCanceledException and not MailRequestException)
        {
            client.Dispose();

            throw new MailRequestException(502, MailAttempt.Describe("IMAP", $"{mailbox.ImapHost}:{mailbox.ImapPort}", mailbox.ImapUser, error, "TLS is required and the password is never sent without it: check the security and the port (TLS: IMAP 993)."));
        }
    }

    private static async Task<IMailFolder> FolderAsync(ImapClient client, string name, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(name))
            return client.Inbox;

        try
        {
            return await client.GetFolderAsync(name.Trim(), cancellation);
        }
        catch (FolderNotFoundException)
        {
            throw new MailRequestException(404, $"The mailbox has no folder named \"{name.Trim()}\".");
        }
    }
}
