using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Features.Notifications;

// Which web mail a mailbox opens in (`admin_mail_notification.inbox_kind`): the words are the ones the API and the apps use. An IMAP
// mailbox on Gmail's server opens in Gmail; any other IMAP server has no web address PowerLoom knows.
public static class InboxKinds
{
    public const string Gmail = "gmail";

    public const string Microsoft365 = "microsoft365";

    public const string Other = "other";

    private const string GmailImapHost = "imap.gmail.com";

    public static string Of(MailboxConnection mailbox)
    {
        return mailbox.Kind switch
        {
            MailboxKinds.Gmail => Gmail,
            MailboxKinds.Microsoft365 => Microsoft365,
            _ => IsGmailImap(mailbox) ? Gmail : Other,
        };
    }

    private static bool IsGmailImap(MailboxConnection mailbox) => string.Equals(mailbox.ImapHost.Trim(), GmailImapHost, StringComparison.OrdinalIgnoreCase);
}
