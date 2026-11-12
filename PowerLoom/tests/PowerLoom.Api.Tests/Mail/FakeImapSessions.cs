using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Imap;
using PowerLoom.MailIntegration.Client.Imap.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// A fake IMAP server for the reader: a folder with a UIDVALIDITY and mails by UID, whichever folder is opened.
public sealed class FakeImapSessions : IImapSessions
{
    private static readonly DateTimeOffset Base = new(2026, 11, 12, 8, 0, 0, TimeSpan.Zero);

    public byte[] Eml { get; } = TestEml.Build("Hi", "a@imap.test", "text");

    public uint UidValidity { get; set; } = 77;

    public List<ImapMessage> Messages { get; } = [new(7, Base.AddMinutes(5), 1200), new(8, Base.AddMinutes(10), 800), new(9, Base.AddMinutes(15), 5000)];

    public List<string> OpenedFolders { get; } = [];

    public int Opened { get; private set; }

    public Task<IImapSession> OpenAsync(MailboxConnection mailbox, CancellationToken cancellation)
    {
        Opened++;
        OpenedFolders.Add(mailbox.Folder);

        return Task.FromResult<IImapSession>(new FakeImapSession(this));
    }

    private sealed class FakeImapSession(FakeImapSessions owner) : IImapSession
    {
        public Task<ImapPosition> PositionAsync(CancellationToken cancellation) => Task.FromResult(new ImapPosition(owner.UidValidity, owner.Messages.Max(message => message.Uid)));

        public Task<IReadOnlyList<ImapMessage>> ListAfterAsync(uint lastUid, CancellationToken cancellation) => Task.FromResult<IReadOnlyList<ImapMessage>>(owner.Messages.Where(message => message.Uid > lastUid).ToList());

        public Task<byte[]> FetchAsync(uint uid, long maxBytes, CancellationToken cancellation) => owner.Eml.Length <= maxBytes ? Task.FromResult(owner.Eml) : throw new MailRequestException(413, "too large");

        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
