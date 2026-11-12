using System.Globalization;
using System.Net;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Client.Models.Graph;

namespace PowerLoom.MailIntegration.Client;

// A Microsoft 365 / Outlook mailbox over Microsoft Graph with the read-only mail scope: the Inbox, or the one folder the mailbox names
// (user decision 2026-11-12), looked up by name among the top-level folders and the Inbox's sub folders. The cursor is the folder's delta
// link (or the next page's link while a run is half way; pages are asked for no larger than the room a run has left): Graph itself says what is new, so nothing is skipped after downtime. A delta
// that Graph no longer knows (410) is a lost cursor.
public sealed class GraphReader(MailApi api, string folder) : IMailboxReader
{
    private const string Host = "https://graph.microsoft.com/";
    private const string Root = "https://graph.microsoft.com/v1.0/me";
    private const string InboxFolder = "inbox";

    public async Task<string> StartAsync(CancellationToken cancellation)
    {
        var folderId = await FolderIdAsync(cancellation);
        var filter = Uri.EscapeDataString($"receivedDateTime ge {DateTimeOffset.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture)}");
        var next = $"{Root}/mailFolders/{Uri.EscapeDataString(folderId)}/messages/delta?$select=id,receivedDateTime&$filter={filter}";
        var page = await api.GetJsonAsync<GraphMessagesDto>(next, cancellation);

        while (page.DeltaLink is null && page.NextLink is not null)
        {
            page = await api.GetJsonAsync<GraphMessagesDto>(page.NextLink, cancellation);
        }

        return page.DeltaLink ?? throw new MailRequestException(502, "Microsoft Graph gave no delta link for the folder.");
    }

    public async Task<MailBatch> ReadAsync(string cursor, DateTimeOffset lastRunAt, int max, CancellationToken cancellation)
    {
        if (!cursor.StartsWith(Host, StringComparison.Ordinal))
            return MailBatch.Lost();

        var mails = new List<MailRef>();

        try
        {
            var page = await api.GetJsonAsync<GraphMessagesDto>(cursor, cancellation, Math.Max(max, 1));

            mails.AddRange(MailsOf(page));

            while (page.NextLink is not null && mails.Count < max)
            {
                page = await api.GetJsonAsync<GraphMessagesDto>(page.NextLink, cancellation, Math.Max(max - mails.Count, 1));
                mails.AddRange(MailsOf(page));
            }

            var ordered = await WithSizesAsync(Ordered(mails), cancellation);

            return page.NextLink is null ? new MailBatch(ordered, page.DeltaLink ?? cursor) : new MailBatch(ordered, page.NextLink, true);
        }
        catch (MailRequestException error) when (error.Status == (int)HttpStatusCode.Gone)
        {
            return MailBatch.Lost();
        }
    }

    public Task<byte[]> FetchAsync(MailRef mail, long maxBytes, CancellationToken cancellation)
    {
        return api.GetBytesAsync($"{Root}/messages/{Uri.EscapeDataString(mail.FetchKey)}/$value", maxBytes, cancellation);
    }

    public async Task CheckAsync(CancellationToken cancellation) => await FolderIdAsync(cancellation);

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    // Graph's message has no size property; the size is the extended property PidTagMessageSize (0x0E08). One small call per mail, so a
    // mail over the cap is skipped before it is fetched. A mail Graph no longer has is left out; a size Graph doesn't give stays unknown (the
    // capped read still protects).
    private async Task<List<MailRef>> WithSizesAsync(List<MailRef> mails, CancellationToken cancellation)
    {
        var sized = new List<MailRef>();

        foreach (var mail in mails)
        {
            try
            {
                var message = await api.GetJsonAsync<GraphSizeDto>($"{Root}/messages/{Uri.EscapeDataString(mail.FetchKey)}?$select=id&$expand=singleValueExtendedProperties($filter=id%20eq%20%27Integer%200x0E08%27)", cancellation);
                var size = message.SingleValueExtendedProperties?.Select(property => long.TryParse(property.Value, out var bytes) ? (long?)bytes : null).FirstOrDefault();

                sized.Add(mail with { SizeBytes = size });
            }
            catch (MailRequestException error) when (error.Status == (int)HttpStatusCode.NotFound)
            {
                continue;
            }
        }

        return sized;
    }

    // A removed message (delta reports those too) is not a mail to handle.
    private static IEnumerable<MailRef> MailsOf(GraphMessagesDto page)
    {
        return (page.Value ?? []).Where(message => message.Removed is null).Select(message => new MailRef(message.Id, message.Id, message.ReceivedDateTime ?? DateTimeOffset.UtcNow));
    }

    private static List<MailRef> Ordered(List<MailRef> mails) => mails.DistinctBy(mail => mail.MessageId).OrderBy(mail => mail.ReceivedAt).ToList();

    private async Task<string> FolderIdAsync(CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(folder))
            return InboxFolder;

        var name = folder.Trim().Replace("'", "''");
        var filter = Uri.EscapeDataString($"displayName eq '{name}'");
        var found = await FindAsync($"{Root}/mailFolders?$filter={filter}&$select=id", cancellation)
            ?? await FindAsync($"{Root}/mailFolders/{InboxFolder}/childFolders?$filter={filter}&$select=id", cancellation);

        return found ?? throw new MailRequestException(404, $"The mailbox has no folder named \"{folder.Trim()}\".");
    }

    private async Task<string?> FindAsync(string url, CancellationToken cancellation)
    {
        var folders = await api.GetJsonAsync<GraphFoldersDto>(url, cancellation);

        return folders.Value?.FirstOrDefault()?.Id;
    }
}
