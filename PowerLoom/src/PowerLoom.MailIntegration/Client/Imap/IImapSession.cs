using PowerLoom.MailIntegration.Client.Imap.Models;

namespace PowerLoom.MailIntegration.Client.Imap;

// An open, signed-in IMAP connection with one folder open read-only. The MailKit session is the real one; the tests use a fake.
public interface IImapSession : IAsyncDisposable
{
    /// <summary>The folder's UIDVALIDITY and its highest UID.</summary>
    Task<ImapPosition> PositionAsync(CancellationToken cancellation);

    /// <summary>The mails with a UID above <paramref name="lastUid"/>.</summary>
    Task<IReadOnlyList<ImapMessage>> ListAfterAsync(uint lastUid, CancellationToken cancellation);

    /// <summary>The mail, read through the cap: past <paramref name="maxBytes"/> it throws <see cref="MailRequestException"/> 413 (the size the server reported can lie), and the connection must not be reused.</summary>
    Task<byte[]> FetchAsync(uint uid, long maxBytes, CancellationToken cancellation);
}
