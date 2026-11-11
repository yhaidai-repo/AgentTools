using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Repos.Models;
using PowerLoom.SqlIntegration.Features.Connections.Models;
using PowerLoom.SqlIntegration.Features.LocalSql.Models;
using PowerLoom.SqlIntegration.Settings;

namespace PowerLoom.Api.Tests.LocalSql;

[Collection(PowerLoomCollection.Name)]
public sealed class LocalSqlEndpointsTests(PowerLoomHost host)
{
    private const string LocalSql = $"/api/vaults/{PowerLoomHost.Vault}/local-sql";
    private const string ReadSql = $"/api/vaults/{PowerLoomHost.Vault}/read-sql";

    private const string Local = "Server=tcp:localhost,1433;Database=Pos_Local;User ID=sa;Password=secret-1;TrustServerCertificate=True";

    [Fact]
    public async Task A_loopback_connection_is_saved_with_its_string_and_returns_only_server_and_database()
    {
        var summary = await host.Host.PostJson(new AddSqlConnectionRequest("lcl-pos", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        var saved = (await ReadLocalAsync()).Find("lcl-pos");

        Assert.Equal(new SqlConnectionSummary("lcl-pos", "tcp:localhost,1433", "Pos_Local", true), summary);
        Assert.Equal(Local, saved!.ConnectionString);
    }

    [Fact]
    public async Task A_host_port_is_saved_with_the_connection_returned_and_changed_or_cleared_on_its_own()
    {
        var added = await host.Host.PostJson(new AddSqlConnectionRequest("lcl-port", Local, 14330), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();
        var moved = await host.Host.PutJson(new SetHostPortRequest(14331), $"{LocalSql}/connections/lcl-port/host-port").Receive<SqlConnectionSummary>();
        var movedSaved = (await ReadLocalAsync()).Find("lcl-port")!.HostPort;
        var cleared = await host.Host.PutJson(new SetHostPortRequest(null), $"{LocalSql}/connections/lcl-port/host-port").Receive<SqlConnectionSummary>();

        Assert.Equal(14330, added!.HostPort);
        Assert.Equal(14331, moved!.HostPort);
        Assert.Equal(14331, movedSaved);
        Assert.Null(cleared!.HostPort);
        Assert.Null((await ReadLocalAsync()).Find("lcl-port")!.HostPort);
    }

    [Fact]
    public async Task A_connection_added_without_a_port_has_none()
    {
        var summary = await host.Host.PostJson(new AddSqlConnectionRequest("lcl-no-port", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        Assert.Null(summary!.HostPort);
        Assert.Null((await ReadLocalAsync()).Find("lcl-no-port")!.HostPort);
    }

    [Theory]
    [InlineData(80)]
    [InlineData(1023)]
    [InlineData(65536)]
    public async Task A_host_port_outside_1024_to_65535_is_refused_when_added_or_set_and_nothing_is_stored(int port)
    {
        var refused = $"lcl-bad-{port}";
        var kept = $"lcl-kept-{port}";

        await AddShouldFailAsync(new AddSqlConnectionRequest(refused, Local, port), HttpStatusCode.BadRequest);
        await host.Host.PostJson(new AddSqlConnectionRequest(kept, Local, 14330), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SetHostPortRequest(port)).ToUrl($"{LocalSql}/connections/{kept}/host-port");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        var saved = await ReadLocalAsync();

        Assert.Null(saved.Find(refused));
        Assert.Equal(14330, saved.Find(kept)!.HostPort);
    }

    [Fact]
    public async Task Setting_the_host_port_of_an_unknown_connection_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SetHostPortRequest(14330)).ToUrl($"{LocalSql}/connections/no-such-connection/host-port");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    [Theory]
    [InlineData("Server=127.0.0.1;Database=Pos")]
    [InlineData("Server=[::1],1433;Database=Pos")]
    [InlineData("Data Source=.\\SQLEXPRESS;Database=Pos")]
    public async Task The_other_loopback_spellings_are_saved(string connectionString)
    {
        var name = $"loop-{Guid.NewGuid():N}"[..20];

        await host.Host.PostJson(new AddSqlConnectionRequest(name, connectionString), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        Assert.NotNull((await ReadLocalAsync()).Find(name));
    }

    [Theory]
    [InlineData("Server=10.0.0.5;Database=Pos;User ID=sa;Password=x")]
    [InlineData("Server=tcp:10.0.0.9,1433;Database=Pos")]
    [InlineData("Server=db.example.com;Database=Pos")]
    [InlineData("Server=host.docker.internal,1433")]
    [InlineData("Server=localhost;Data Source=10.0.0.5")]
    public async Task A_remote_server_is_refused_when_saved_and_nothing_is_stored(string connectionString)
    {
        var before = (await ReadLocalAsync()).Connections.Count;

        await AddShouldFailAsync(new AddSqlConnectionRequest("remote-attempt", connectionString), HttpStatusCode.BadRequest);

        var after = await ReadLocalAsync();

        Assert.Equal(before, after.Connections.Count);
        Assert.Null(after.Find("remote-attempt"));
    }

    [Fact]
    public async Task A_taken_name_and_an_invalid_name_are_refused()
    {
        await host.Host.PostJson(new AddSqlConnectionRequest("lcl-taken", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        await AddShouldFailAsync(new AddSqlConnectionRequest("LCL-TAKEN", Local), HttpStatusCode.Conflict);
        await AddShouldFailAsync(new AddSqlConnectionRequest("has space", Local), HttpStatusCode.BadRequest);
        await AddShouldFailAsync(new AddSqlConnectionRequest("no-server", "Database=Pos"), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Local_SQL_keeps_its_own_rows_and_a_name_is_never_used_by_both_kinds()
    {
        await host.Host.PostJson(new AddSqlConnectionRequest("read-only-one", "Server=10.0.0.5;Database=Pos"), $"{ReadSql}/connections").Receive<SqlConnectionSummary>();
        await host.Host.PostJson(new AddSqlConnectionRequest("local-one", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        await AddShouldFailAsync(new AddSqlConnectionRequest("READ-ONLY-ONE", Local), HttpStatusCode.Conflict);
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new AddSqlConnectionRequest("local-one", "Server=db1;Database=Pos")).ToUrl($"{ReadSql}/connections");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });

        var local = await ReadLocalAsync();
        var read = await ReadReadSqlAsync();

        Assert.Null(local.Find("read-only-one"));
        Assert.Null(read.Find("local-one"));
        Assert.NotNull(local.Find("local-one"));
        Assert.NotNull(read.Find("read-only-one"));
    }

    [Fact]
    public async Task The_vault_switch_and_a_connection_switch_are_saved_and_a_removed_connection_is_gone()
    {
        await host.Host.PostJson(new AddSqlConnectionRequest("lcl-switched", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();
        await host.Host.Scenario(scenario => scenario.Put.Json(new EnabledRequest(true)).ToUrl(LocalSql));

        var off = await host.Host.PutJson(new EnabledRequest(false), $"{LocalSql}/connections/lcl-switched/enabled").Receive<SqlConnectionSummary>();
        var switched = await ReadLocalAsync();

        await host.Host.Scenario(scenario => scenario.Delete.Url($"{LocalSql}/connections/lcl-switched"));

        var removed = await ReadLocalAsync();

        Assert.False(off!.Enabled);
        Assert.True(switched.Enabled);
        Assert.False(switched.Find("lcl-switched")!.Enabled);
        Assert.Null(removed.Find("lcl-switched"));
    }

    [Fact]
    public async Task The_Local_SQL_switch_leaves_Read_SQLs_switch_alone()
    {
        await host.Host.Scenario(scenario => scenario.Put.Json(new EnabledRequest(false)).ToUrl(ReadSql));
        await host.Host.Scenario(scenario => scenario.Put.Json(new EnabledRequest(true)).ToUrl(LocalSql));

        Assert.True((await ReadLocalAsync()).Enabled);
        Assert.False((await ReadReadSqlAsync()).Enabled);
    }

    [Fact]
    public async Task An_unknown_connection_or_vault_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new EnabledRequest(true)).ToUrl($"{LocalSql}/connections/no-such-connection/enabled");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new EnabledRequest(true)).ToUrl("/api/vaults/no-such-vault/local-sql");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    [Fact]
    public async Task The_test_asks_the_runner_only_for_a_local_host_with_the_saved_string_or_the_typed_one()
    {
        var tester = host.Host.Services.GetRequiredService<FakeSqlConnectionTester>();
        const string typed = "Server=127.0.0.1;Database=Other";

        await host.Host.PostJson(new AddSqlConnectionRequest("lcl-tested", Local), $"{LocalSql}/connections").Receive<SqlConnectionSummary>();

        var saved = await host.Host.PostJson(new TestSqlConnectionRequest("lcl-tested", null), $"{LocalSql}/test").Receive<SqlConnectionCheck>();
        var savedString = tester.LastConnectionString;
        var fromForm = await host.Host.PostJson(new TestSqlConnectionRequest("lcl-tested", typed), $"{LocalSql}/test").Receive<SqlConnectionCheck>();

        Assert.Equal(tester.Answer, saved);
        Assert.Equal(Local, savedString);
        Assert.Equal(tester.Answer, fromForm);
        Assert.Equal(typed, tester.LastConnectionString);
    }

    [Fact]
    public async Task A_remote_string_is_answered_without_the_runner_when_tested()
    {
        var tester = host.Host.Services.GetRequiredService<FakeSqlConnectionTester>();
        const string remote = "Server=10.0.0.5;Database=Pos";
        var before = tester.LastConnectionString;

        var check = await host.Host.PostJson(new TestSqlConnectionRequest(null, remote), $"{LocalSql}/test").Receive<SqlConnectionCheck>();

        Assert.False(check!.Ok);
        Assert.Contains("Local SQL changes only this PC's own SQL Server", check.Message);
        Assert.Equal(before, tester.LastConnectionString);
    }

    [Fact]
    public async Task An_empty_test_is_refused_and_an_unknown_saved_connection_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new TestSqlConnectionRequest(null, " ")).ToUrl($"{LocalSql}/test");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new TestSqlConnectionRequest("no-such-connection", null)).ToUrl($"{LocalSql}/test");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    private async Task AddShouldFailAsync(AddSqlConnectionRequest request, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"{LocalSql}/connections");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private async Task<LocalSqlSettings> ReadLocalAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<LocalSqlSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task<ReadSqlSettings> ReadReadSqlAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ReadSqlSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }
}
