using PowerLoom.MailIntegration.Client.Imap.Models;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.MailIntegration.Client.Imap;

// An IMAP mailbox: host, port, user and app password; the Inbox, or the one folder the mailbox names (user decision 2026-11-12). The cursor is
// "UIDVALIDITY:last UID": a mail is new when its UID is above the last one. A changed UIDVALIDITY means the server renumbered the folder, so
// the cursor is lost. A mail is keyed "UIDVALIDITY:UID", not by its Message-ID header, which the sender controls. The session opens on first
// use and stays open for the run.
public sealed class ImapReader(IImapSessions sessions, MailboxConnection mailbox) : IMailboxReader
{
    private IImapSession? _session;

    public async Task<string> StartAsync(CancellationToken cancellation) => CursorOf(await (await SessionAsync(cancellation)).PositionAsync(cancellation), null);

    public async Task<MailBatch> ReadAsync(string cursor, DateTimeOffset lastRunAt, int max, CancellationToken cancellation)
    {
        var session = await SessionAsync(cancellation);
        var position = await session.PositionAsync(cancellation);
        var (validity, lastUid) = ParseCursor(cursor);

        if (validity != position.UidValidity)
            return MailBatch.Lost();

        var listed = (await session.ListAfterAsync(lastUid, cancellation)).Where(message => message.Uid > lastUid).OrderBy(message => message.Uid).ToList();
        var batch = listed.Take(Math.Max(max, 0)).ToList();

        return new MailBatch(batch.Select(message => MailRefOf(position.UidValidity, message)).ToList(), CursorOf(position, batch.LastOrDefault()?.Uid ?? lastUid), listed.Count > batch.Count);
    }

    public async Task<byte[]> FetchAsync(MailRef mail, long maxBytes, CancellationToken cancellation)
    {
        try
        {
            return await (await SessionAsync(cancellation)).FetchAsync(uint.Parse(mail.FetchKey), maxBytes, cancellation);
        }
        catch (MailRequestException error) when (error.Status == 413)
        {
            await DropSessionAsync();

            throw;
        }
    }

    public async Task CheckAsync(CancellationToken cancellation) => await SessionAsync(cancellation);

    public ValueTask DisposeAsync() => DropSessionAsync();

    // A read cut short leaves the connection in the middle of a literal: it is closed, and the next call opens a new one.
    private async ValueTask DropSessionAsync()
    {
        var session = _session;

        _session = null;

        if (session is not null)
            await session.DisposeAsync();
    }

    private static MailRef MailRefOf(uint validity, ImapMessage message) => new($"{validity}:{message.Uid}", message.Uid.ToString(), message.ReceivedAt, message.SizeBytes);

    private static string CursorOf(ImapPosition position, uint? lastUid) => $"{position.UidValidity}:{lastUid ?? position.LastUid}";

    private static (uint Validity, uint LastUid) ParseCursor(string cursor)
    {
        var parts = cursor.Split(':');

        return parts.Length == 2 && uint.TryParse(parts[0], out var validity) && uint.TryParse(parts[1], out var last) ? (validity, last) : (0, 0);
    }

    private async Task<IImapSession> SessionAsync(CancellationToken cancellation) => _session ??= await sessions.OpenAsync(mailbox, cancellation);
}
