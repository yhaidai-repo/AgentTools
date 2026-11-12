using Microsoft.Extensions.Options;
using PowerLoom.MailIntegration.Client.Imap;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// Picks the reader for a mailbox's kind: Gmail and Graph over HTTP with the mailbox's own access token (every body read through the
// size cap; a Gmail message arrives base64 inside JSON, hence twice the mail cap), IMAP over MailKit.
public sealed class MailboxReaders(IHttpClientFactory httpClients, MailTokenSource tokens, IImapSessions imapSessions, IOptions<MailOptions> options) : IMailboxReaders
{
    public IMailboxReader For(string vault, MailboxConnection mailbox)
    {
        return mailbox.Kind switch
        {
            MailboxKinds.Gmail => new GmailReader(Api(vault, mailbox, "Gmail"), mailbox.Folder),
            MailboxKinds.Microsoft365 => new GraphReader(Api(vault, mailbox, "Microsoft Graph"), mailbox.Folder),
            MailboxKinds.Imap => new ImapReader(imapSessions, mailbox),
            _ => throw new MailRequestException(400, $"Unknown mailbox kind \"{mailbox.Kind}\"."),
        };
    }

    private MailApi Api(string vault, MailboxConnection mailbox, string service)
    {
        return new MailApi(httpClients, cancellation => tokens.AccessTokenAsync(vault, mailbox.Id, cancellation), service, options.Value.MaxMessageBytes * 2);
    }
}
