using System.Net;
using PowerLoom.Infrastructure.OAuth;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Client.Models.Gmail;

namespace PowerLoom.MailIntegration.Client;

// A Gmail mailbox over the Gmail API with the read-only scope: the Inbox, or the one label the mailbox names (user decision 2026-11-12).
// The cursor is Gmail's history id: what was added to the label since it, complete and in order, so nothing is skipped after downtime. When
// Gmail no longer keeps that history (about a week), the mail since the last run is listed by date instead and the cursor starts again.
public sealed class GmailReader(MailApi api, string label) : IMailboxReader
{
    private const string Root = "https://gmail.googleapis.com/gmail/v1/users/me";
    private const string InboxLabelId = "INBOX";
    private const int PageSize = 100;
    private const string ListMarker = "list|";
    private static readonly TimeSpan Overlap = TimeSpan.FromHours(1);

    public async Task<string> StartAsync(CancellationToken cancellation)
    {
        await LabelIdAsync(cancellation);

        return await HistoryIdNowAsync(cancellation);
    }

    public async Task<MailBatch> ReadAsync(string cursor, DateTimeOffset lastRunAt, int max, CancellationToken cancellation)
    {
        var labelId = await LabelIdAsync(cancellation);

        if (cursor.StartsWith(ListMarker, StringComparison.Ordinal))
            return await ContinueListingAsync(labelId, cursor, max, cancellation);

        try
        {
            return await ReadHistoryAsync(labelId, cursor, max, cancellation);
        }
        catch (MailRequestException error) when (error.Status == (int)HttpStatusCode.NotFound)
        {
            return await ListPageAsync(labelId, await HistoryIdNowAsync(cancellation), (lastRunAt - Overlap).ToUnixTimeSeconds(), null, max, cancellation);
        }
    }

    public async Task<byte[]> FetchAsync(MailRef mail, long maxBytes, CancellationToken cancellation)
    {
        var message = await api.GetJsonAsync<GmailMessageDto>($"{Root}/messages/{Uri.EscapeDataString(mail.FetchKey)}?format=raw", cancellation);
        var raw = message.Raw ?? throw new MailRequestException(502, "Gmail returned the mail without its raw content.");
        var bytes = Base64Url.Decode(raw);

        return bytes.Length <= maxBytes ? bytes : throw new MailRequestException(413, $"The mail is larger than the {maxBytes / 1024 / 1024} MB cap.");
    }

    public async Task CheckAsync(CancellationToken cancellation) => await StartAsync(cancellation);

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    private async Task<string> HistoryIdNowAsync(CancellationToken cancellation) => (await api.GetJsonAsync<GmailProfileDto>($"{Root}/profile", cancellation)).HistoryId;

    private async Task<string> LabelIdAsync(CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(label))
            return InboxLabelId;

        var labels = await api.GetJsonAsync<GmailLabelsDto>($"{Root}/labels", cancellation);
        var found = labels.Labels?.FirstOrDefault(entry => string.Equals(entry.Name, label.Trim(), StringComparison.OrdinalIgnoreCase) || entry.Id == label.Trim());

        return found?.Id ?? throw new MailRequestException(404, $"Gmail has no label named \"{label.Trim()}\".");
    }

    // The history records after the cursor whole, until `max` mails are in: the cursor is the last record taken, or Gmail's latest history id.
    private async Task<MailBatch> ReadHistoryAsync(string labelId, string cursor, int max, CancellationToken cancellation)
    {
        var added = new List<(string Record, string Message)>();
        var latest = cursor;
        string? page = null;

        do
        {
            var url = $"{Root}/history?startHistoryId={Uri.EscapeDataString(cursor)}&historyTypes=messageAdded&labelId={Uri.EscapeDataString(labelId)}&maxResults={PageSize}{(page is null ? "" : $"&pageToken={Uri.EscapeDataString(page)}")}";
            var history = await api.GetJsonAsync<GmailHistoryDto>(url, cancellation);

            added.AddRange((history.History ?? []).SelectMany(record => (record.MessagesAdded ?? []).Select(entry => (record.Id, entry.Message.Id))));
            latest = history.HistoryId ?? latest;
            page = history.NextPageToken;
        }
        while (page is not null && added.Count < max);

        return await BatchAsync(added, latest, page is not null, Math.Max(max, 1), cancellation);
    }

    private async Task<MailBatch> BatchAsync(List<(string Record, string Message)> added, string latest, bool morePages, int max, CancellationToken cancellation)
    {
        var taken = new List<(string Record, string Message)>();

        foreach (var record in added.GroupBy(entry => entry.Record))
        {
            if (taken.Count >= max)
                break;

            taken.AddRange(record);
        }

        var consumedAll = taken.Count == added.Count && !morePages;
        var mails = await DatedAsync(taken.Select(entry => entry.Message).Distinct(), cancellation);

        return new MailBatch(mails, consumedAll ? latest : taken[^1].Record, !consumedAll);
    }

    // A listing in progress is the cursor itself: "list|history id taken at the start|since (unix seconds)|next page token", so a big backlog
    // advances `max` mails per run and is never listed from scratch again. The history id taken at the start becomes the cursor at the end.
    private Task<MailBatch> ContinueListingAsync(string labelId, string cursor, int max, CancellationToken cancellation)
    {
        var parts = cursor.Split('|', 4);

        if (parts.Length != 4 || !long.TryParse(parts[2], out var since))
            return Task.FromResult(MailBatch.Lost());

        return ListPageAsync(labelId, parts[1], since, parts[3].Length == 0 ? null : parts[3], max, cancellation);
    }

    private async Task<MailBatch> ListPageAsync(string labelId, string historyId, long sinceSeconds, string? pageToken, int max, CancellationToken cancellation)
    {
        var url = $"{Root}/messages?labelIds={Uri.EscapeDataString(labelId)}&q=after:{sinceSeconds}&maxResults={Math.Clamp(max, 1, PageSize)}{(pageToken is null ? "" : $"&pageToken={Uri.EscapeDataString(pageToken)}")}";
        var list = await api.GetJsonAsync<GmailListDto>(url, cancellation);
        var mails = await DatedAsync(list.Messages?.Select(message => message.Id) ?? [], cancellation);

        return list.NextPageToken is null ? new MailBatch(mails, historyId) : new MailBatch(mails, $"{ListMarker}{historyId}|{sinceSeconds}|{list.NextPageToken}", true);
    }

    // Each mail's date and size, from the cheap `minimal` view; a mail deleted since is left out.
    private async Task<List<MailRef>> DatedAsync(IEnumerable<string> ids, CancellationToken cancellation)
    {
        var mails = new List<MailRef>();

        foreach (var id in ids)
        {
            var mail = await DatedOrNullAsync(id, cancellation);

            if (mail is not null)
                mails.Add(mail);
        }

        return mails.OrderBy(mail => mail.ReceivedAt).ToList();
    }

    private async Task<MailRef?> DatedOrNullAsync(string id, CancellationToken cancellation)
    {
        try
        {
            var message = await api.GetJsonAsync<GmailMessageDto>($"{Root}/messages/{Uri.EscapeDataString(id)}?format=minimal", cancellation);

            return new MailRef(id, id, DateTimeOffset.FromUnixTimeMilliseconds(long.Parse(message.InternalDate ?? "0")), message.SizeEstimate);
        }
        catch (MailRequestException error) when (error.Status == (int)HttpStatusCode.NotFound)
        {
            return null;
        }
    }
}
