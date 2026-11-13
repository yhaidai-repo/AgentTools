using MailKit;
using MailKit.Net.Imap;
using MailKit.Search;
using PowerLoom.MailIntegration.Client.Imap.Models;

namespace PowerLoom.MailIntegration.Client.Imap;

public sealed class MailKitImapSession(ImapClient client, IMailFolder folder) : IImapSession
{
    public Task<ImapPosition> PositionAsync(CancellationToken cancellation)
    {
        var next = folder.UidNext?.Id ?? 1;

        return Task.FromResult(new ImapPosition(folder.UidValidity, next > 0 ? next - 1 : 0));
    }

    // "n:*" always answers with at least the last mail, even below n, so the reader keeps only UIDs above the last one.
    public async Task<IReadOnlyList<ImapMessage>> ListAfterAsync(uint lastUid, CancellationToken cancellation)
    {
        var uids = await folder.SearchAsync(SearchQuery.Uids(new UniqueIdRange(new UniqueId(lastUid + 1), UniqueId.MaxValue)), cancellation);
        var summaries = await folder.FetchAsync(uids, MessageSummaryItems.UniqueId | MessageSummaryItems.InternalDate | MessageSummaryItems.Size, cancellation);

        return summaries.Select(summary => new ImapMessage(summary.UniqueId.Id, summary.InternalDate ?? DateTimeOffset.UtcNow, summary.Size)).ToList();
    }

    public async Task<byte[]> FetchAsync(uint uid, long maxBytes, CancellationToken cancellation)
    {
        // BODY.PEEK[]<0.n>: the server sends at most n bytes, one more than the cap, so a mail over it is seen as too large without being
        // buffered whole, whatever size the server reported earlier.
        var count = (int)Math.Min(maxBytes + 1, int.MaxValue);
        using var body = await folder.GetStreamAsync(new UniqueId(uid), "", 0, count, cancellation);
        using var content = new MemoryStream();

        await body.CopyToAsync(content, cancellation);

        return content.Length > maxBytes ? throw new MailRequestException(413, $"The mail is larger than the {maxBytes / 1024 / 1024} MB cap.") : content.ToArray();
    }

    public async ValueTask DisposeAsync()
    {
        if (client.IsConnected)
            await client.DisconnectAsync(true);

        client.Dispose();
    }
}
