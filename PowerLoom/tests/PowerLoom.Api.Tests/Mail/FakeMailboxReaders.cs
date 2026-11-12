using System.Collections.Concurrent;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The host's mailbox readers in the tests: a fake mailbox per mailbox id, and a record of which folder each reader was opened for.
public sealed class FakeMailboxReaders : IMailboxReaders
{
    private readonly ConcurrentDictionary<string, FakeMailbox> _mailboxes = new();

    public ConcurrentQueue<(string MailboxId, string Kind, string Folder)> Opened { get; } = new();

    public FakeMailbox MailboxOf(MailboxConnection mailbox) => _mailboxes.GetOrAdd(mailbox.Id, _ => new FakeMailbox(mailbox.Kind));

    public IMailboxReader For(string vault, MailboxConnection mailbox)
    {
        Opened.Enqueue((mailbox.Id, mailbox.Kind, mailbox.Folder));

        return MailboxOf(mailbox);
    }

    public void Forget(string mailboxId) => _mailboxes.TryRemove(mailboxId, out _);
}
