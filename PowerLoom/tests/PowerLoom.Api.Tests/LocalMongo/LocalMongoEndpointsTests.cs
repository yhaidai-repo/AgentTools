using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.AzureIntegration.Features.LocalMongo.Models;
using PowerLoom.AzureIntegration.Features.Resources.Models;
using PowerLoom.AzureIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Features.Repos.Models;

namespace PowerLoom.Api.Tests.LocalMongo;

[Collection(PowerLoomCollection.Name)]
public sealed class LocalMongoEndpointsTests(PowerLoomHost host)
{
    private const string LocalMongo = $"/api/vaults/{PowerLoomHost.Vault}/local-mongo";
    private const string ReadAzure = $"/api/vaults/{PowerLoomHost.Vault}/read-azure";

    private const string Local = "mongodb://scratch:secret-1@localhost:27018/App_Local?authSource=admin";

    [Fact]
    public async Task A_loopback_string_is_saved_with_its_string_and_returns_only_server_and_database()
    {
        var summary = await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-typed", Local), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();

        var saved = (await ReadLocalAsync()).Find("lm-typed")!;

        Assert.Equal(new LocalMongoConnectionSummary("lm-typed", "localhost:27018", "App_Local", true), summary);
        Assert.Equal(Local, saved.ConnectionString);
        Assert.False(saved.Managed);
    }

    [Theory]
    [InlineData("mongodb://10.0.0.5:27017/app")]
    [InlineData("mongodb://db.example.com")]
    [InlineData("mongodb://localhost@evil.example.com:27017")]
    [InlineData("mongodb://localhost,evil.example.com")]
    [InlineData("mongodb+srv://cluster.example.com/app")]
    [InlineData("Server=localhost;Database=Pos")]
    public async Task A_remote_or_unreadable_string_is_refused_when_saved_and_nothing_is_stored(string connectionString)
    {
        var before = (await ReadLocalAsync()).Connections.Count;

        await AddShouldFailAsync(new AddLocalMongoConnectionRequest("lm-remote", connectionString), HttpStatusCode.BadRequest);

        var after = await ReadLocalAsync();

        Assert.Equal(before, after.Connections.Count);
        Assert.Null(after.Find("lm-remote"));
    }

    [Fact]
    public async Task Without_a_string_PowerLoom_starts_a_server_and_saves_a_managed_connection_whose_sign_in_the_page_never_gets()
    {
        var provisioner = host.Host.Services.GetRequiredService<FakeLocalMongoProvisioner>();

        var summary = await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-started", null, 27150), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();

        var saved = (await ReadLocalAsync()).Find("lm-started")!;

        Assert.Contains($"{PowerLoomHost.Vault}/lm-started", provisioner.Provisioned);
        Assert.Equal(new LocalMongoConnectionSummary("lm-started", $"powerloom-mongo-{PowerLoomHost.Vault}-lm-started:27017", "", true, 27150), summary);
        Assert.True(saved.Managed);
        Assert.Equal(27150, saved.HostPort);
        Assert.StartsWith("mongodb://powerloom:", saved.ConnectionString);
        Assert.Contains(Uri.EscapeDataString(FakeLocalMongoProvisioner.Password), saved.ConnectionString);
        Assert.EndsWith("/?authSource=admin&directConnection=true", saved.ConnectionString);
        Assert.DoesNotContain(FakeLocalMongoProvisioner.Password, System.Text.Json.JsonSerializer.Serialize(summary));
    }

    [Fact]
    public async Task A_server_that_could_not_be_started_saves_nothing_and_says_why()
    {
        var provisioner = host.Host.Services.GetRequiredService<FakeLocalMongoProvisioner>();

        provisioner.Failure = Problem.Conflict("The Local Mongo instance work/lm-failed exists already");

        try
        {
            await AddShouldFailAsync(new AddLocalMongoConnectionRequest("lm-failed"), HttpStatusCode.Conflict);
        }
        finally
        {
            provisioner.Failure = null;
        }

        Assert.Null((await ReadLocalAsync()).Find("lm-failed"));
    }

    [Theory]
    [InlineData(80)]
    [InlineData(1023)]
    [InlineData(65536)]
    public async Task A_host_port_outside_1024_to_65535_is_refused_and_nothing_is_started(int port)
    {
        var provisioner = host.Host.Services.GetRequiredService<FakeLocalMongoProvisioner>();
        var started = provisioner.Provisioned.Count;

        await AddShouldFailAsync(new AddLocalMongoConnectionRequest($"lm-port-{port}", null, port), HttpStatusCode.BadRequest);

        Assert.Equal(started, provisioner.Provisioned.Count);
    }

    [Fact]
    public async Task A_taken_name_and_an_invalid_name_are_refused()
    {
        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-taken", Local), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();

        await AddShouldFailAsync(new AddLocalMongoConnectionRequest("LM-TAKEN", Local), HttpStatusCode.Conflict);
        await AddShouldFailAsync(new AddLocalMongoConnectionRequest("has space", Local), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task A_name_is_never_used_by_both_Local_Mongo_and_a_Read_Azure_Mongo_account()
    {
        await host.Host.PostJson(new AddAzureResourceRequest("lm-read-mongo", "mongo", null, "mongodb://reader:pw@10.0.0.7:27017/"), $"{ReadAzure}/resources").Receive<AzureResourceSummary>();
        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-local-one", Local), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();

        await AddShouldFailAsync(new AddLocalMongoConnectionRequest("LM-READ-MONGO", Local), HttpStatusCode.Conflict);
        await AddShouldFailAsync(new AddLocalMongoConnectionRequest("10.0.0.7:27017"), HttpStatusCode.BadRequest);
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new AddAzureResourceRequest("lm-local-one", "mongo", null, "mongodb://reader:pw@10.0.0.8:27017/")).ToUrl($"{ReadAzure}/resources");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new AddAzureResourceRequest("other-name", "mongo", null, "mongodb://reader:pw@localhost:27018/")).ToUrl($"{ReadAzure}/resources");
            scenario.StatusCodeShouldBe(HttpStatusCode.OK);
        });

        Assert.Null((await ReadLocalAsync()).Find("LM-READ-MONGO"));
        Assert.NotNull((await ReadLocalAsync()).Find("lm-local-one"));
    }

    [Fact]
    public async Task The_vault_switch_and_a_connection_switch_are_saved_and_a_removed_connection_is_gone()
    {
        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-switched", Local), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();
        await host.Host.Scenario(scenario => scenario.Put.Json(new EnabledRequest(true)).ToUrl(LocalMongo));

        var off = await host.Host.PutJson(new EnabledRequest(false), $"{LocalMongo}/connections/lm-switched/enabled").Receive<LocalMongoConnectionSummary>();
        var switched = await ReadLocalAsync();

        await host.Host.Scenario(scenario => scenario.Delete.Url($"{LocalMongo}/connections/lm-switched"));

        Assert.False(off!.Enabled);
        Assert.True(switched.Enabled);
        Assert.False(switched.Find("lm-switched")!.Enabled);
        Assert.Null((await ReadLocalAsync()).Find("lm-switched"));
    }

    [Fact]
    public async Task Removing_a_managed_connection_removes_its_container_and_removing_a_typed_one_does_not()
    {
        var provisioner = host.Host.Services.GetRequiredService<FakeLocalMongoProvisioner>();

        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-gone-managed"), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();
        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-gone-typed", Local), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();
        await host.Host.Scenario(scenario => scenario.Delete.Url($"{LocalMongo}/connections/lm-gone-managed"));
        await host.Host.Scenario(scenario => scenario.Delete.Url($"{LocalMongo}/connections/lm-gone-typed"));

        Assert.Contains($"{PowerLoomHost.Vault}/lm-gone-managed", provisioner.Removed);
        Assert.DoesNotContain($"{PowerLoomHost.Vault}/lm-gone-typed", provisioner.Removed);
        Assert.Null((await ReadLocalAsync()).Find("lm-gone-managed"));
    }

    [Fact]
    public async Task A_connection_stays_when_its_container_can_not_be_removed()
    {
        var provisioner = host.Host.Services.GetRequiredService<FakeLocalMongoProvisioner>();

        await host.Host.PostJson(new AddLocalMongoConnectionRequest("lm-stuck"), $"{LocalMongo}/connections").Receive<LocalMongoConnectionSummary>();

        provisioner.Failure = new Problem(502, "The sandbox service doesn't answer.");

        try
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Delete.Url($"{LocalMongo}/connections/lm-stuck");
                scenario.StatusCodeShouldBe(HttpStatusCode.BadGateway);
            });
        }
        finally
        {
            provisioner.Failure = null;
        }

        Assert.NotNull((await ReadLocalAsync()).Find("lm-stuck"));
    }

    [Fact]
    public async Task An_unknown_connection_or_vault_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new EnabledRequest(true)).ToUrl($"{LocalMongo}/connections/no-such-connection/enabled");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new EnabledRequest(true)).ToUrl("/api/vaults/no-such-vault/local-mongo");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    private async Task AddShouldFailAsync(AddLocalMongoConnectionRequest request, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"{LocalMongo}/connections");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private async Task<LocalMongoSettings> ReadLocalAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<LocalMongoSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
    }
}
