using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.SqlIntegration.Features.LocalSql;
using PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

namespace PowerLoom.Api.Tests.Cleanup;

public sealed class SqlBackupsCleanerTests
{
    private const string Vault = "docs";
    private static readonly DateTimeOffset Now = new(2026, 11, 8, 12, 0, 0, TimeSpan.Zero);

    private static readonly string Instances = $$"""[{"vault":"{{Vault}}","name":"one","host":"powerloom-sql-docs-one"},{"vault":"{{Vault}}","name":"two","host":"powerloom-sql-docs-two"}]""";

    [Fact]
    public async Task Only_automatic_backups_past_the_buffer_that_are_not_the_newest_of_their_database_go()
    {
        var service = new FakeSandbox();

        service.Backups("one",
            Backup("manual-old", "manual", "shop", 70),
            Backup("template-old", "template", "shop", 90),
            Backup("auto-old", "auto", "shop", 60),
            Backup("auto-older", "auto", "shop", 50),
            Backup("auto-recent", "auto", "shop", 5),
            Backup("auto-only", "auto", "lone", 100),
            Backup("auto-under-manual", "auto", "kept", 100),
            Backup("manual-newest", "manual", "kept", 5));

        var result = await CleanAsync(service);

        Assert.Equal(["/sql-local/docs/one/backups/auto-old", "/sql-local/docs/one/backups/auto-older", "/sql-local/docs/one/backups/auto-under-manual"], service.Deleted.Order().ToList());
        Assert.Equal(3, result.Actions.Count);
        Assert.All(result.Actions, action => Assert.True(action.Deleted));
        Assert.Null(result.Note);
    }

    [Fact]
    public async Task The_newest_backup_of_a_database_stays_even_when_it_is_automatic_and_past_the_buffer()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-a", "auto", "shop", 80), Backup("auto-b", "auto", "shop", 40), Backup("auto-c", "auto", "orders", 90));

        var result = await CleanAsync(service);

        Assert.Equal(["/sql-local/docs/one/backups/auto-a"], service.Deleted);
        Assert.Single(result.Actions);
    }

    [Fact]
    public async Task A_backup_on_the_edge_of_the_buffer_stays()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-edge", "auto", "shop", 30), Backup("auto-new", "auto", "shop", 1));

        var result = await CleanAsync(service);

        Assert.Empty(service.Deleted);
        Assert.Empty(result.Actions);
    }

    [Fact]
    public async Task Rows_the_cleanup_cannot_place_are_never_deleted()
    {
        var service = new FakeSandbox();

        service.BackupsJson("one", """[null,{"id":"no-date","kind":"auto","database":"shop"},{"kind":"auto","database":"shop","createdAt":"2026-01-01T00:00:00Z"},{"id":"no-db","kind":"auto","createdAt":"2026-01-01T00:00:00Z"},{"id":"no-kind","database":"shop","createdAt":"2026-01-01T00:00:00Z"}]""");

        var result = await CleanAsync(service);

        Assert.Empty(service.Deleted);
        Assert.Empty(result.Actions);
    }

    [Fact]
    public async Task A_dry_run_lists_the_backups_with_size_and_date_and_deletes_nothing()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-old", "auto", "shop", 60, 4096), Backup("auto-new", "auto", "shop", 2));

        var result = await CleanAsync(service, new CleanupSettings { DryRun = true, SqlAutoBackupDays = 30 });
        var action = Assert.Single(result.Actions);

        Assert.Empty(service.Deleted);
        Assert.False(action.Deleted);
        Assert.Equal("one/shop/auto-old", action.Target);
        Assert.Equal(4096, action.Bytes);
        Assert.Equal(Now.AddDays(-60), action.Since);
    }

    [Fact]
    public async Task A_preview_deletes_nothing_even_when_the_settings_delete()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));

        var result = await CleanAsync(service, new CleanupSettings { DryRun = false, SqlAutoBackupDays = 30 }, preview: true);

        Assert.Empty(service.Deleted);
        Assert.Single(result.Actions);
        Assert.All(result.Actions, action => Assert.False(action.Deleted));
    }

    [Fact]
    public async Task Zero_days_switches_the_store_off_without_calling_the_service()
    {
        var service = new FakeSandbox();

        var result = await CleanAsync(service, new CleanupSettings { DryRun = false, SqlAutoBackupDays = 0 });

        Assert.Empty(service.Requests);
        Assert.Empty(result.Actions);
        Assert.Equal("off (0 days)", result.Note);
    }

    [Theory]
    [InlineData("", "token")]
    [InlineData("http://sandbox:3000", "")]
    [InlineData("not a url", "token")]
    public async Task A_service_that_is_not_configured_is_a_note_and_is_not_called(string url, string token)
    {
        var service = new FakeSandbox();

        var result = await CleanAsync(service, url: url, token: token);

        Assert.Empty(service.Requests);
        Assert.Empty(result.Actions);
        Assert.Contains("sandbox service", result.Note);
    }

    [Fact]
    public async Task A_service_that_is_down_is_a_note_and_not_an_error()
    {
        var service = new FakeSandbox { Failure = new HttpRequestException("connection refused") };

        var result = await CleanAsync(service);

        Assert.Empty(result.Actions);
        Assert.Contains("didn't answer", result.Note);
    }

    [Fact]
    public async Task A_service_that_times_out_is_a_note_and_not_an_error()
    {
        var service = new FakeSandbox { Failure = new TaskCanceledException("timed out") };

        var result = await CleanAsync(service);

        Assert.Empty(result.Actions);
        Assert.Contains("didn't answer", result.Note);
    }

    [Theory]
    [InlineData(HttpStatusCode.InternalServerError)]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.NotFound)]
    public async Task A_service_that_answers_an_error_is_a_note_and_not_an_error(HttpStatusCode status)
    {
        var service = new FakeSandbox { ListStatus = status };

        var result = await CleanAsync(service);

        Assert.Empty(result.Actions);
        Assert.Contains("didn't answer", result.Note);
        Assert.Empty(service.Deleted);
    }

    [Theory]
    [InlineData("not json at all")]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("{\"vault\":\"docs\",\"name\":\"one\"}")]
    public async Task An_answer_that_is_not_a_list_of_instances_is_a_note_and_not_an_error(string body)
    {
        var service = new FakeSandbox { InstancesBody = body };

        var result = await CleanAsync(service);

        Assert.Empty(result.Actions);
        Assert.Contains("didn't answer", result.Note);
    }

    [Fact]
    public async Task An_instance_whose_backups_cannot_be_read_is_a_note_and_the_others_are_still_cleaned()
    {
        var service = new FakeSandbox();

        service.BackupsStatus["one"] = HttpStatusCode.InternalServerError;
        service.Backups("two", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));

        var result = await CleanAsync(service);

        Assert.Equal(["/sql-local/docs/two/backups/auto-old"], service.Deleted);
        Assert.Single(result.Actions);
        Assert.Equal("1 instance(s) didn't answer; tried again tomorrow", result.Note);
    }

    [Fact]
    public async Task A_backup_the_service_does_not_remove_is_a_failed_action_and_the_next_one_is_still_tried()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-a", "auto", "shop", 80), Backup("auto-b", "auto", "shop", 60), Backup("auto-c", "auto", "shop", 2));
        service.DeleteStatus["auto-a"] = HttpStatusCode.InternalServerError;

        var result = await CleanAsync(service);

        Assert.Equal(2, service.Deleted.Count);
        Assert.Equal(2, result.Actions.Count);
        Assert.Contains(result.Actions, action => action.Target == "one/shop/auto-a" && action.Error is not null && !action.Deleted);
        Assert.Contains(result.Actions, action => action.Target == "one/shop/auto-b" && action.Error is null && action.Deleted);
    }

    [Fact]
    public async Task Instances_of_another_vault_are_ignored()
    {
        var service = new FakeSandbox { InstancesBody = """[{"vault":"other","name":"three"},{"name":"four"},{"vault":"docs","name":""},null,{"vault":"docs","name":"one"}]""" };

        service.Backups("one", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));
        service.Backups("three", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));
        service.Backups("four", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));

        await CleanAsync(service);

        Assert.Equal(["/sql-local/docs/one/backups/auto-old"], service.Deleted);
    }

    [Fact]
    public async Task The_service_is_asked_with_the_bearer_token_and_only_backups_are_listed_or_deleted_never_a_container_or_volume()
    {
        var service = new FakeSandbox();

        service.Backups("one", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));
        service.Backups("two", Backup("auto-old", "auto", "shop", 60), Backup("auto-new", "auto", "shop", 2));

        await CleanAsync(service, url: "http://sandbox:3000/", token: "secret-token");

        Assert.Equal("http://sandbox:3000/sql-local?vault=docs", service.Requests[0].Uri);
        Assert.All(service.Requests, request => Assert.Equal("Bearer secret-token", request.Authorization));
        Assert.All(service.Requests, request => Assert.Contains(request.Method, new[] { HttpMethod.Get, HttpMethod.Delete }));
        Assert.All(service.Requests.Skip(1), request => Assert.Contains("/backups", request.Uri));
        Assert.DoesNotContain(service.Requests, request => request.Method == HttpMethod.Delete && !request.Uri.Contains("/backups/", StringComparison.Ordinal));
        Assert.DoesNotContain(service.Requests, request => request.Method == HttpMethod.Post || request.Method == HttpMethod.Put);
    }

    [Fact]
    public async Task The_storage_is_every_complete_backup_of_every_kind_of_the_vaults_own_instances()
    {
        var service = new FakeSandbox { InstancesBody = """[{"vault":"docs","name":"one"},{"vault":"docs","name":"two"},{"vault":"other","name":"three"}]""" };

        service.Backups("one", Backup("auto-new", "auto", "shop", 1, 1), Backup("manual", "manual", "shop", 60, 20), Backup("template", "template", "shop", 90, 300));
        service.BackupsJson("two", $$"""[{{Backup("auto-old", "auto", "shop", 60, 4000)}},{"id":"no-date","kind":"auto","database":"shop","sizeBytes":50000}]""");
        service.Backups("three", Backup("auto-theirs", "auto", "shop", 60, 600000));

        var size = await MeasureAsync(service);

        Assert.Equal(new AreaSize(4321), size);
        Assert.All(service.Requests, request => Assert.Equal(HttpMethod.Get, request.Method));
    }

    [Fact]
    public async Task An_instance_whose_backups_cannot_be_read_leaves_a_note_and_the_others_still_count()
    {
        var service = new FakeSandbox();

        service.BackupsStatus["one"] = HttpStatusCode.InternalServerError;
        service.Backups("two", Backup("auto-old", "auto", "shop", 60));

        var size = await MeasureAsync(service);

        Assert.Equal(new AreaSize(1024, "1 instance(s) didn't answer"), size);
    }

    [Fact]
    public async Task The_storage_of_a_service_that_is_not_configured_is_unknown_and_it_is_not_called()
    {
        var service = new FakeSandbox();

        var size = await MeasureAsync(service, url: "");

        Assert.Empty(service.Requests);
        Assert.Equal(0, size.Bytes);
        Assert.Contains("sandbox service isn't set", size.Note);
    }

    [Fact]
    public async Task The_storage_of_a_service_that_is_down_is_unknown()
    {
        var service = new FakeSandbox { Failure = new HttpRequestException("connection refused") };

        var size = await MeasureAsync(service);

        Assert.Equal(AreaSize.Unknown("the sandbox service didn't answer"), size);
    }

    private static Task<CleanerResult> CleanAsync(FakeSandbox service, CleanupSettings? settings = null, bool preview = false, string url = "http://sandbox:3000", string token = "token")
    {
        var context = new CleanupContext(Vault, settings ?? new CleanupSettings { DryRun = false, SqlAutoBackupDays = 30 }, Now, preview);

        return CleanerOf(service, url, token).CleanAsync(context, CancellationToken.None);
    }

    private static Task<AreaSize> MeasureAsync(FakeSandbox service, string url = "http://sandbox:3000") =>
        CleanerOf(service, url, "token").MeasureAsync(Vault, CancellationToken.None);

    private static SqlBackupsCleaner CleanerOf(FakeSandbox service, string url, string token)
    {
        var options = Options.Create(new SandboxServiceOptions { Url = url, Token = token });
        var backups = new HttpSandboxSqlBackups(new FakeClients(service), options, NullLogger<HttpSandboxSqlBackups>.Instance);

        return new SqlBackupsCleaner(backups);
    }

    private static string Backup(string id, string kind, string database, int daysOld, long sizeBytes = 1024) =>
        $"{{\"id\":\"{id}\",\"label\":null,\"kind\":\"{kind}\",\"database\":\"{database}\",\"createdAt\":\"{Now.AddDays(-daysOld):yyyy-MM-ddTHH:mm:ssZ}\",\"sizeBytes\":{sizeBytes}}}";

    private sealed record SeenRequest(HttpMethod Method, string Uri, string? Authorization);

    private sealed class FakeSandbox : HttpMessageHandler
    {
        private readonly Dictionary<string, string> backupsOf = [];

        public string InstancesBody { get; set; } = Instances;

        public HttpStatusCode ListStatus { get; set; } = HttpStatusCode.OK;

        public Exception? Failure { get; set; }

        public Dictionary<string, HttpStatusCode> BackupsStatus { get; } = [];

        public Dictionary<string, HttpStatusCode> DeleteStatus { get; } = [];

        public List<SeenRequest> Requests { get; } = [];

        public List<string> Deleted { get; } = [];

        public void Backups(string instance, params string[] backups) => BackupsJson(instance, $"[{string.Join(",", backups)}]");

        public void BackupsJson(string instance, string json) => backupsOf[instance] = json;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellation)
        {
            var uri = request.RequestUri!;

            Requests.Add(new SeenRequest(request.Method, uri.ToString(), request.Headers.Authorization?.ToString()));

            if (Failure is not null)
                throw Failure;

            return Task.FromResult(request.Method == HttpMethod.Delete ? Remove(uri.AbsolutePath) : List(uri.AbsolutePath));
        }

        private HttpResponseMessage List(string path)
        {
            if (ListStatus != HttpStatusCode.OK)
                return Answer(ListStatus, "{}");

            var parts = path.Trim('/').Split('/');

            if (parts.Length == 1)
                return Answer(HttpStatusCode.OK, InstancesBody);

            var status = BackupsStatus.GetValueOrDefault(parts[2], HttpStatusCode.OK);

            return Answer(status, backupsOf.GetValueOrDefault(parts[2], "[]"));
        }

        private HttpResponseMessage Remove(string path)
        {
            Deleted.Add(path);

            var id = path.Split('/').Last();
            var status = DeleteStatus.GetValueOrDefault(id, HttpStatusCode.NoContent);

            return new HttpResponseMessage(status);
        }

        private static HttpResponseMessage Answer(HttpStatusCode status, string body) =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }

    private sealed class FakeClients(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }
}
