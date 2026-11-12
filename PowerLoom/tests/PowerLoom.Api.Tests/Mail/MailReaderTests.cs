using System.Net;
using System.Text;
using System.Text.Json;
using PowerLoom.Infrastructure.OAuth;
using PowerLoom.MailIntegration.Client;
using PowerLoom.MailIntegration.Client.Imap;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Settings;

namespace PowerLoom.Api.Tests.Mail;

// The three kinds of mailbox against fakes: Gmail and Graph over a scripted HTTP server, IMAP over a fake session. Each reads on the
// provider's own cursor (Gmail history id, Graph delta link, IMAP UIDVALIDITY and last UID), the Inbox by default and the one folder or
// label a mailbox names, and fetches each mail as .eml. No network.
public sealed class MailReaderTests
{
    private const string GmailRoot = "https://gmail.googleapis.com/gmail/v1/users/me";
    private const string GraphRoot = "https://graph.microsoft.com/v1.0/me";
    private static readonly DateTimeOffset LastRun = new(2026, 11, 12, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Gmail_starts_at_the_history_id_of_the_mailbox_now_and_checks_the_label()
    {
        var http = GmailServer();
        await using var reader = new GmailReader(Api(http, "Gmail"), "receipts");

        Assert.Equal("500", await reader.StartAsync(CancellationToken.None));
        Assert.Contains(http.Requests, request => request.Url.EndsWith("/labels"));

        await using var missing = new GmailReader(Api(http, "Gmail"), "Nope");
        var refused = await Assert.ThrowsAsync<MailRequestException>(() => missing.StartAsync(CancellationToken.None));

        Assert.Equal((404, "Gmail has no label named \"Nope\"."), (refused.Status, refused.Message));
    }

    [Fact]
    public async Task Gmail_reads_what_was_added_to_the_inbox_since_the_history_id_and_dates_and_sizes_each_mail()
    {
        var http = GmailServer();
        await using var reader = new GmailReader(Api(http, "Gmail"), "");

        var batch = await reader.ReadAsync("100", LastRun, 10, CancellationToken.None);

        Assert.Equal(["m1", "m2", "m3"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal([1200L, 800L, 90_000_000L], batch.Mails.Select(mail => mail.SizeBytes ?? 0));
        Assert.Equal(("110", false, false), (batch.Cursor, batch.More, batch.CursorLost));
        Assert.Contains(http.Requests, request => request.Url.Contains("/history?startHistoryId=100&historyTypes=messageAdded&labelId=INBOX"));
        Assert.All(http.Requests, request => Assert.Equal("Bearer token-123", request.Authorization));
        Assert.DoesNotContain(http.Requests, request => request.Url.EndsWith("/labels"));
    }

    [Fact]
    public async Task Gmail_stops_at_a_history_record_when_enough_mails_are_in_and_the_cursor_is_that_record()
    {
        await using var reader = new GmailReader(Api(GmailServer(), "Gmail"), "");

        var batch = await reader.ReadAsync("100", LastRun, 1, CancellationToken.None);

        Assert.Equal(["m1"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal(("101", true), (batch.Cursor, batch.More));
    }

    [Fact]
    public async Task Gmail_reads_the_label_a_mailbox_names()
    {
        var http = GmailServer();
        await using var reader = new GmailReader(Api(http, "Gmail"), "receipts");

        await reader.ReadAsync("100", LastRun, 10, CancellationToken.None);

        Assert.Contains(http.Requests, request => request.Url.Contains("labelId=Label_7"));
    }

    [Fact]
    public async Task Gmail_lists_by_date_over_all_pages_when_it_no_longer_keeps_the_history_and_starts_the_cursor_again()
    {
        var http = GmailServer();
        await using var reader = new GmailReader(Api(http, "Gmail"), "");

        var first = await reader.ReadAsync("1", LastRun, 2, CancellationToken.None);
        var second = await reader.ReadAsync(first.Cursor, LastRun.AddDays(3), 2, CancellationToken.None);

        Assert.Equal(["m2", "m3"], first.Mails.Select(mail => mail.MessageId));
        Assert.Equal(($"list|500|{LastRun.AddHours(-1).ToUnixTimeSeconds()}|p2", true), (first.Cursor, first.More));
        Assert.Equal(["m1", "m4"], second.Mails.Select(mail => mail.MessageId));
        Assert.Equal(("500", false), (second.Cursor, second.More));
        Assert.Contains(http.Requests, request => request.Url.Contains("q=after:" + LastRun.AddHours(-1).ToUnixTimeSeconds()) && request.Url.Contains("maxResults=2"));
        Assert.DoesNotContain(http.Requests.Skip(http.Requests.FindIndex(request => request.Url.Contains("pageToken=p2"))), request => request.Url.Contains("after:" + LastRun.AddDays(2).ToUnixTimeSeconds()));
    }

    [Fact]
    public async Task Gmail_fetches_a_mail_as_its_raw_message_and_refuses_one_over_the_cap()
    {
        var eml = TestEml.Build("Hello", "a@vendor.test", "body");
        var http = GmailServer(eml);
        await using var reader = new GmailReader(Api(http, "Gmail"), "");

        Assert.Equal(eml, await reader.FetchAsync(new MailRef("m1", "m1", LastRun), 1_000_000, CancellationToken.None));

        var refused = await Assert.ThrowsAsync<MailRequestException>(() => reader.FetchAsync(new MailRef("m1", "m1", LastRun), 10, CancellationToken.None));

        Assert.Equal(413, refused.Status);
    }

    [Fact]
    public async Task Graph_starts_at_the_delta_link_after_paging_through_the_folders_recent_mail()
    {
        var http = GraphServer();
        await using var reader = new GraphReader(Api(http, "Graph"), "");

        Assert.Equal($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=start", await reader.StartAsync(CancellationToken.None));
        Assert.Contains(http.Requests, request => request.Url.Contains("/mailFolders/inbox/messages/delta?") && request.Url.Contains("receivedDateTime%20ge%20"));
    }

    [Fact]
    public async Task Graph_reads_what_the_delta_link_reports_new_skips_removed_mails_and_keeps_the_new_delta_link()
    {
        await using var reader = new GraphReader(Api(GraphServer(), "Graph"), "");

        var batch = await reader.ReadAsync($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=start", LastRun, 10, CancellationToken.None);

        Assert.Equal(["g1", "g2"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal([3000L, 40_000_000L], batch.Mails.Select(mail => mail.SizeBytes ?? 0));
        Assert.Equal(($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=next", false), (batch.Cursor, batch.More));
    }

    [Fact]
    public async Task Graph_stops_between_pages_when_enough_mails_are_in_and_keeps_the_next_page_link_as_the_cursor()
    {
        await using var reader = new GraphReader(Api(GraphServer(), "Graph"), "");

        var batch = await reader.ReadAsync($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=paged", LastRun, 1, CancellationToken.None);

        Assert.Equal(["g1"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal(($"{GraphRoot}/second-page", true), (batch.Cursor, batch.More));
    }

    [Fact]
    public async Task Graph_asks_for_pages_no_larger_than_the_room_a_run_has_left()
    {
        var preferred = new List<string>();
        var http = new FakeMailHttp().Route($"{GraphRoot}/", (request, _) =>
        {
            preferred.AddRange(request.Headers.TryGetValues("Prefer", out var values) ? values : []);

            return request.RequestUri!.AbsolutePath.Contains("second") ? (HttpStatusCode.OK, $$"""{"value":[{"id":"g2","receivedDateTime":"2026-11-12T08:20:00Z"}],"@odata.deltaLink":"{{GraphRoot}}/delta-end"}""") : !request.RequestUri.AbsolutePath.EndsWith("/delta") ? (HttpStatusCode.OK, """{"id":"x","singleValueExtendedProperties":[]}""") : (HttpStatusCode.OK, $$"""{"value":[{"id":"g1","receivedDateTime":"2026-11-12T08:10:00Z"}],"@odata.nextLink":"{{GraphRoot}}/second"}""");
        });
        await using var reader = new GraphReader(Api(http, "Graph"), "");

        var batch = await reader.ReadAsync($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=x", LastRun, 3, CancellationToken.None);

        Assert.Equal(["g1", "g2"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal(["odata.maxpagesize=3", "odata.maxpagesize=2"], preferred);
    }

    [Fact]
    public async Task Graph_reports_a_delta_it_no_longer_knows_and_a_cursor_that_is_not_its_own_as_lost()
    {
        await using var reader = new GraphReader(Api(GraphServer(), "Graph"), "");

        Assert.True((await reader.ReadAsync($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=old", LastRun, 10, CancellationToken.None)).CursorLost);
        Assert.True((await reader.ReadAsync("https://evil.test/delta", LastRun, 10, CancellationToken.None)).CursorLost);
    }

    [Fact]
    public async Task Graph_reads_the_folder_a_mailbox_names_and_fetches_the_mime_content_up_to_the_cap()
    {
        var eml = TestEml.Build("Hello", "a@vendor.test", "body");
        var http = GraphServer(eml);
        await using var reader = new GraphReader(Api(http, "Graph"), "Projects");

        await reader.StartAsync(CancellationToken.None);

        Assert.Contains(http.Requests, request => request.Url.Contains("/mailFolders/folder-projects/messages/delta?"));
        Assert.Equal(eml, await reader.FetchAsync(new MailRef("g1", "g1", LastRun), 1_000_000, CancellationToken.None));
        Assert.Contains(http.Requests, request => request.Url.EndsWith("/messages/g1/$value"));

        var tooBig = await Assert.ThrowsAsync<MailRequestException>(() => reader.FetchAsync(new MailRef("g1", "g1", LastRun), 10, CancellationToken.None));
        await using var missing = new GraphReader(Api(http, "Graph"), "Nope");
        var refused = await Assert.ThrowsAsync<MailRequestException>(() => missing.StartAsync(CancellationToken.None));

        Assert.Equal((413, 404), (tooBig.Status, refused.Status));
    }

    [Fact]
    public async Task Imap_starts_at_the_uidvalidity_and_last_uid_and_opens_the_inbox_or_the_named_folder()
    {
        var sessions = new FakeImapSessions();
        var inbox = new MailboxConnection { Id = "i1", Kind = MailboxKinds.Imap, ImapHost = "imap.test", ImapUser = "me", ImapPassword = "pw" };
        var orders = new MailboxConnection { Id = "i2", Kind = MailboxKinds.Imap, ImapHost = "imap.test", ImapUser = "me", ImapPassword = "pw", Folder = "INBOX.Orders" };

        await using var first = new ImapReader(sessions, inbox);
        await using var second = new ImapReader(sessions, orders);

        Assert.Equal("77:9", await first.StartAsync(CancellationToken.None));

        await second.CheckAsync(CancellationToken.None);

        Assert.Equal(["", "INBOX.Orders"], sessions.OpenedFolders);
    }

    [Fact]
    public async Task Imap_reads_the_uids_above_the_last_one_keyed_by_uidvalidity_and_uid_and_moves_the_cursor_with_them()
    {
        var sessions = new FakeImapSessions();
        await using var reader = new ImapReader(sessions, new MailboxConnection { Id = "i1", Kind = MailboxKinds.Imap });

        var batch = await reader.ReadAsync("77:7", LastRun, 1, CancellationToken.None);
        var rest = await reader.ReadAsync(batch.Cursor, LastRun, 10, CancellationToken.None);

        Assert.Equal(["77:8"], batch.Mails.Select(mail => mail.MessageId));
        Assert.Equal(("77:8", true), (batch.Cursor, batch.More));
        Assert.Equal(["77:9"], rest.Mails.Select(mail => mail.MessageId));
        Assert.Equal((5000L, "77:9", false), (rest.Mails[0].SizeBytes, rest.Cursor, rest.More));
        Assert.Equal(sessions.Eml, await reader.FetchAsync(rest.Mails[0], 1_000_000, CancellationToken.None));
    }

    [Fact]
    public async Task Imap_reads_a_mail_through_the_cap_whatever_size_the_server_reported_and_opens_a_new_connection_after_a_cut_off_read()
    {
        var sessions = new FakeImapSessions();
        await using var reader = new ImapReader(sessions, new MailboxConnection { Id = "i1", Kind = MailboxKinds.Imap });
        var mail = new MailRef("77:7", "7", LastRun, 10);

        var refused = await Assert.ThrowsAsync<MailRequestException>(() => reader.FetchAsync(mail, 10, CancellationToken.None));
        var fetched = await reader.FetchAsync(mail, 1_000_000, CancellationToken.None);

        Assert.Equal((413, 2), (refused.Status, sessions.Opened));
        Assert.Equal(sessions.Eml, fetched);
    }

    [Fact]
    public async Task An_answer_is_read_through_a_byte_cap_whether_it_is_json_or_bytes_and_one_that_announces_more_is_not_read()
    {
        var big = new string('x', 5000);
        var http = new FakeMailHttp().Json($"{GmailRoot}/profile", $$"""{"historyId":"{{big}}"}""");
        var api = new MailApi(http, _ => Task.FromResult("t"), "Gmail", 1000);

        var json = await Assert.ThrowsAsync<MailRequestException>(() => api.GetJsonAsync<Dictionary<string, string>>($"{GmailRoot}/profile", CancellationToken.None));
        var bytes = await Assert.ThrowsAsync<MailRequestException>(() => api.GetBytesAsync($"{GmailRoot}/profile", 100, CancellationToken.None));

        Assert.Equal((413, 413), (json.Status, bytes.Status));
    }

    [Fact]
    public async Task Imap_reports_a_changed_uidvalidity_as_a_lost_cursor()
    {
        var sessions = new FakeImapSessions { UidValidity = 78 };
        await using var reader = new ImapReader(sessions, new MailboxConnection { Id = "i1", Kind = MailboxKinds.Imap });

        Assert.True((await reader.ReadAsync("77:7", LastRun, 10, CancellationToken.None)).CursorLost);
    }

    [Fact]
    public void An_imap_mailbox_connects_with_tls_from_the_first_byte_or_with_starttls_that_must_succeed_and_never_in_plain_text()
    {
        var implicitTls = new MailboxConnection { ImapSsl = true };
        var startTls = new MailboxConnection { ImapSsl = false };

        Assert.Equal(MailKit.Security.SecureSocketOptions.SslOnConnect, ImapSecurity.For(implicitTls));
        Assert.Equal(MailKit.Security.SecureSocketOptions.StartTls, ImapSecurity.For(startTls));
        Assert.DoesNotContain(new[] { ImapSecurity.For(implicitTls), ImapSecurity.For(startTls) }, option => option is MailKit.Security.SecureSocketOptions.None or MailKit.Security.SecureSocketOptions.Auto or MailKit.Security.SecureSocketOptions.StartTlsWhenAvailable);
    }

    private static MailApi Api(IHttpClientFactory http, string service) => new(http, _ => Task.FromResult("token-123"), service);

    private static FakeMailHttp GmailServer(byte[]? raw = null)
    {
        var http = new FakeMailHttp();
        var sizes = new Dictionary<string, long> { ["m1"] = 1200, ["m2"] = 800, ["m3"] = 90_000_000, ["m4"] = 10 };
        var first = """{"history":[{"id":"101","messagesAdded":[{"message":{"id":"m1"}}]},{"id":"102","messagesAdded":[{"message":{"id":"m2"}},{"message":{"id":"m3"}}]}],"historyId":"110"}""";

        http.Json($"{GmailRoot}/profile", """{"historyId":"500"}""");
        http.Json($"{GmailRoot}/labels", """{"labels":[{"id":"INBOX","name":"INBOX"},{"id":"Label_7","name":"Receipts"}]}""");
        http.Route($"{GmailRoot}/history?", (request, _) => request.RequestUri!.Query.Contains("startHistoryId=100") ? (HttpStatusCode.OK, first) : (HttpStatusCode.NotFound, """{"error":{"code":404,"message":"Requested entity was not found."}}"""));
        http.Route($"{GmailRoot}/messages?", (request, _) => request.RequestUri!.Query.Contains("pageToken") ? (HttpStatusCode.OK, """{"messages":[{"id":"m1"},{"id":"m4"}]}""") : (HttpStatusCode.OK, """{"messages":[{"id":"m3"},{"id":"m2"}],"nextPageToken":"p2"}"""));
        http.Route($"{GmailRoot}/messages/", (request, _) => (HttpStatusCode.OK, GmailMessage(request.RequestUri!.AbsolutePath.Split('/')[^1], request.RequestUri.Query.Contains("format=raw"), sizes, raw)));

        return http;
    }

    private static string GmailMessage(string id, bool wantsRaw, Dictionary<string, long> sizes, byte[]? raw)
    {
        var date = LastRun.AddMinutes(5 + id.Length + id[^1]).ToUnixTimeMilliseconds().ToString();

        return JsonSerializer.Serialize(new { id, internalDate = date, sizeEstimate = sizes.GetValueOrDefault(id), raw = wantsRaw && raw is not null ? Base64Url.Encode(raw) : null });
    }

    private static string GraphSize(string id)
    {
        var sizes = new Dictionary<string, string> { ["g1"] = "3000", ["g2"] = "40000000" };

        return JsonSerializer.Serialize(new { id, singleValueExtendedProperties = sizes.ContainsKey(id) ? new[] { new { id = "Integer 0x0E08", value = sizes[id] } } : [] });
    }

    private static FakeMailHttp GraphServer(byte[]? mime = null)
    {
        var http = new FakeMailHttp();
        var start = $"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=start";

        http.Route($"{GraphRoot}/mailFolders?", (request, _) => request.RequestUri!.Query.Contains("Projects") ? (HttpStatusCode.OK, """{"value":[{"id":"folder-projects"}]}""") : (HttpStatusCode.OK, """{"value":[]}"""));
        http.Json($"{GraphRoot}/mailFolders/inbox/childFolders", """{"value":[]}""");
        http.Route($"{GraphRoot}/mailFolders/inbox/messages/delta?%24select", (_, _) => (HttpStatusCode.OK, $$"""{"value":[],"@odata.nextLink":"{{GraphRoot}}/start-page"}"""));
        http.Route($"{GraphRoot}/mailFolders/inbox/messages/delta?$select", (_, _) => (HttpStatusCode.OK, $$"""{"value":[],"@odata.nextLink":"{{GraphRoot}}/start-page"}"""));
        http.Json($"{GraphRoot}/mailFolders/folder-projects/messages/delta", $$"""{"value":[],"@odata.deltaLink":"{{GraphRoot}}/mailFolders/folder-projects/messages/delta?$deltatoken=p"}""");
        http.Json($"{GraphRoot}/start-page", $$"""{"value":[{"id":"early","receivedDateTime":"2026-11-12T08:00:00Z"}],"@odata.deltaLink":"{{start}}"}""");
        http.Json(start, $$$"""{"value":[{"id":"g1","receivedDateTime":"2026-11-12T08:10:00Z"},{"id":"gone","@removed":{"reason":"deleted"}},{"id":"g2","receivedDateTime":"2026-11-12T08:20:00Z"}],"@odata.deltaLink":"{{{GraphRoot}}}/mailFolders/inbox/messages/delta?$deltatoken=next"}""");
        http.Json($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=paged", $$"""{"value":[{"id":"g1","receivedDateTime":"2026-11-12T08:10:00Z"}],"@odata.nextLink":"{{GraphRoot}}/second-page"}""");
        http.Route($"{GraphRoot}/mailFolders/inbox/messages/delta?$deltatoken=old", (_, _) => (HttpStatusCode.Gone, """{"error":{"code":"syncStateNotFound"}}"""));
        http.Route($"{GraphRoot}/messages/", (request, _) => (HttpStatusCode.OK, GraphSize(request.RequestUri!.AbsolutePath.Split('/')[^1])));
        http.Route($"{GraphRoot}/messages/g1/$value", (_, _) => (HttpStatusCode.OK, Encoding.Latin1.GetString(mime ?? [])));

        return http;
    }
}
