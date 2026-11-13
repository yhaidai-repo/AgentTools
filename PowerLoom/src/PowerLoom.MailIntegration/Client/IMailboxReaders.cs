using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client;

// The reader of a connected mailbox, by its kind. The tests replace it with fake mailboxes; nothing else needs to know the kinds.
public interface IMailboxReaders
{
    IMailboxReader For(string vault, MailboxConnection mailbox);
}
