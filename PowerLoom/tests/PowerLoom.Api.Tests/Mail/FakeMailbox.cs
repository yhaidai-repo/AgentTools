using MimeKit;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// An in-memory mailbox of one kind, read the way the sync reads a real one (no network). Its cursor is the number of mails it held; the
// kind shapes the message ids like the provider's: a Gmail id, a Graph id, an IMAP "UIDVALIDITY:UID".
public sealed class FakeMailbox(string kind) : IMailboxReader
{
    private readonly List<(MailRef Ref, byte[] Eml)> _mails = [];

    public string Kind { get; } = kind;

    // Set to make the next reads fail (a signed-out or unreachable mailbox).
    public string? ListingError { get; set; }

    // Set to make the next read report a lost cursor.
    public bool LoseCursor { get; set; }

    // Set to make every read hang until it is cancelled (a hostile server).
    public bool Hang { get; set; }

    // The Authentication-Results header the next added mails carry.
    public string? AuthenticationResults { get; set; }

    // While no AuthenticationResults is set: the authserv-id under which the mailbox's provider vouches for each added mail's From domain
    // (DMARC and DKIM pass); null = the mails carry no Authentication-Results header.
    public string? ProviderAuthservId { get; set; }

    // Subjects whose fetch fails.
    public HashSet<string> FailingSubjects { get; } = [];

    // Subjects whose fetch hangs until it is cancelled (a mail that never arrives).
    public HashSet<string> HangingSubjects { get; } = [];

    // Runs when a read begins (a test removes the mailbox while the run is going).
    public Func<Task>? OnRead { get; set; }

    // The size a mail with this subject reports when listed (the cap is checked against it).
    public Dictionary<string, long> ReportedSizes { get; } = [];

    public int Fetches { get; private set; }

    public int Listings { get; private set; }

    public int Starts { get; private set; }

    public MailRef Add(string subject, string from, string text, DateTimeOffset received, string? html = null, params (string Name, string Type, byte[] Bytes)[] attachments)
    {
        var number = _mails.Count + 1;
        var id = Kind switch
        {
            MailboxKinds.Gmail => $"18c{number:D4}",
            MailboxKinds.Microsoft365 => $"AAMkAD-{number:D4}",
            _ => $"77:{number}",
        };
        var mail = new MailRef(id, $"fetch-{number}", received, ReportedSizes.TryGetValue(subject, out var size) ? size : null);

        _mails.Add((mail, TestEml.Build(subject, from, text, html, AuthenticationResults ?? ProviderPassFor(from), attachments)));

        return mail;
    }

    // A mail a test built itself (headers and parts of its own): it gets the provider's Authentication-Results on top, as Add's mails do.
    public MailRef Add(MimeMessage message, DateTimeOffset received)
    {
        var from = message.From.Mailboxes.Single().Address;
        var verdict = AuthenticationResults ?? ProviderPassFor(from);

        if (verdict is not null)
            message.Headers.Insert(0, new Header("Authentication-Results", verdict));

        return AddEml(message, received);
    }

    private MailRef AddEml(MimeMessage message, DateTimeOffset received)
    {
        using var stream = new MemoryStream();

        message.WriteTo(stream);

        var number = _mails.Count + 1;
        var mail = new MailRef($"77:{number}", $"fetch-{number}", received);

        _mails.Add((mail, stream.ToArray()));

        return mail;
    }

    private string? ProviderPassFor(string from)
    {
        var domain = MailboxAddress.Parse(from).Domain;

        return ProviderAuthservId is null ? null : $"{ProviderAuthservId}; dkim=pass header.d={domain}; spf=pass smtp.mailfrom={domain}; dmarc=pass header.from={domain}";
    }

    public byte[] EmlOf(MailRef mail) => _mails.Single(entry => entry.Ref.MessageId == mail.MessageId).Eml;

    public Task<string> StartAsync(CancellationToken cancellation)
    {
        Starts++;

        return ErrorOrAsync(() => _mails.Count.ToString(), cancellation);
    }

    public async Task<MailBatch> ReadAsync(string cursor, DateTimeOffset lastRunAt, int max, CancellationToken cancellation)
    {
        Listings++;

        if (OnRead is not null)
            await OnRead();

        return await ErrorOrAsync(() => Batch(int.Parse(cursor), max), cancellation);
    }

    public async Task<byte[]> FetchAsync(MailRef mail, long maxBytes, CancellationToken cancellation)
    {
        Fetches++;

        var found = _mails.Single(entry => entry.Ref.FetchKey == mail.FetchKey);
        var subject = MimeKit.MimeMessage.Load(new MemoryStream(found.Eml)).Subject ?? "";

        if (HangingSubjects.Contains(subject))
            await Task.Delay(Timeout.Infinite, cancellation);

        if (FailingSubjects.Contains(subject))
            throw new MailRequestException(502, "The mailbox could not deliver the mail.");

        return found.Eml.Length <= maxBytes ? found.Eml : throw new MailRequestException(413, "too large");
    }

    public Task CheckAsync(CancellationToken cancellation) => ErrorOrAsync(() => 0, cancellation);

    public ValueTask DisposeAsync() => ValueTask.CompletedTask;

    private MailBatch Batch(int from, int max)
    {
        if (LoseCursor)
            return MailBatch.Lost();

        var fresh = _mails.Skip(from).ToList();
        var taken = fresh.Take(max).ToList();

        return new MailBatch(taken.Select(mail => mail.Ref).ToList(), (from + taken.Count).ToString(), fresh.Count > taken.Count);
    }

    private async Task<T> ErrorOrAsync<T>(Func<T> answer, CancellationToken cancellation)
    {
        if (Hang)
            await Task.Delay(Timeout.Infinite, cancellation);

        return ListingError is null ? answer() : throw new MailRequestException(401, ListingError);
    }
}
