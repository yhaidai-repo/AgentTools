using PowerLoom.MailIntegration.Client.Models;

namespace PowerLoom.MailIntegration.Client;

// One connected mailbox, read only, with the provider's own cursor (Gmail history id, Graph delta link, IMAP UIDVALIDITY and last UID) so
// nothing is skipped after downtime. Kept open for one sync run, then disposed.
public interface IMailboxReader : IAsyncDisposable
{
    /// <summary>The mailbox's position now. The first run, and a lost cursor, start here: the mail already there counts as seen.</summary>
    Task<string> StartAsync(CancellationToken cancellation);

    /// <summary>The mails new since <paramref name="cursor"/>, oldest first, at most about <paramref name="max"/>. <paramref name="lastRunAt"/> serves a provider that lost the cursor and re-lists by date.</summary>
    Task<MailBatch> ReadAsync(string cursor, DateTimeOffset lastRunAt, int max, CancellationToken cancellation);

    /// <summary>The mail as an RFC 822 message (.eml); a mail over <paramref name="maxBytes"/> is refused before it is read.</summary>
    Task<byte[]> FetchAsync(MailRef mail, long maxBytes, CancellationToken cancellation);

    /// <summary>Signs in and opens the folder; throws <see cref="MailRequestException"/> with the reason when it can't.</summary>
    Task CheckAsync(CancellationToken cancellation);
}
