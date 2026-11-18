using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.AzureIntegration.Features.LocalMongo;
using PowerLoom.AzureIntegration.Settings;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.LocalMongo;

[Collection(PowerLoomCollection.Name)]
public sealed class LocalMongoAddRaceTests(PowerLoomHost host)
{
    private const string Local = "mongodb://scratch:secret-1@localhost:27018/app?authSource=admin";

    [Fact]
    public async Task A_change_made_while_a_server_starts_is_kept_and_the_new_connection_is_added_to_it()
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<LocalMongoSettingsStore>();
        var provisioner = new FakeLocalMongoProvisioner();

        provisioner.WhileProvisioning = () => AddOtherAsync(store, "race-other");

        var added = await ConnectionsOf(scope, store, provisioner).AddAsync(PowerLoomHost.Vault, "race-new", null, null, CancellationToken.None);
        var saved = await store.ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.True(added.Ok);
        Assert.NotNull(saved.Find("race-other"));
        Assert.NotNull(saved.Find("race-new"));
        Assert.Empty(provisioner.Removed);
    }

    [Fact]
    public async Task A_name_taken_while_a_server_starts_is_refused_and_the_server_is_removed_again()
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<LocalMongoSettingsStore>();
        var provisioner = new FakeLocalMongoProvisioner();

        provisioner.WhileProvisioning = () => AddOtherAsync(store, "race-taken");

        var added = await ConnectionsOf(scope, store, provisioner).AddAsync(PowerLoomHost.Vault, "race-taken", null, null, CancellationToken.None);

        Assert.False(added.Ok);
        Assert.Equal(409, added.Problem.Status);
        Assert.Contains($"{PowerLoomHost.Vault}/race-taken", provisioner.Removed);
        Assert.False((await store.ReadAsync(PowerLoomHost.Vault, CancellationToken.None)).Find("race-taken")!.Managed);
    }

    [Fact]
    public async Task A_server_whose_connection_could_not_be_saved_is_removed_again_and_the_failure_is_not_hidden()
    {
        using var scope = host.Host.Services.CreateScope();
        var provisioner = new FakeLocalMongoProvisioner();
        var store = new FailingSaveStore(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());

        await Assert.ThrowsAsync<InvalidOperationException>(() => ConnectionsOf(scope, store, provisioner).AddAsync(PowerLoomHost.Vault, "race-unsaved", null, null, CancellationToken.None));

        Assert.Contains($"{PowerLoomHost.Vault}/race-unsaved", provisioner.Removed);
        Assert.Null((await scope.ServiceProvider.GetRequiredService<LocalMongoSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None)).Find("race-unsaved"));
    }

    private static async Task AddOtherAsync(LocalMongoSettingsStore store, string name)
    {
        var settings = await store.ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        settings.Connections.Add(new LocalMongoConnectionSettings { Name = name, Server = "localhost:27018", ConnectionString = Local });
        await store.SaveAsync(PowerLoomHost.Vault, settings, CancellationToken.None);
    }

    private static LocalMongoConnections ConnectionsOf(IServiceScope scope, LocalMongoSettingsStore store, ILocalMongoProvisioner provisioner) =>
        new(store, scope.ServiceProvider.GetRequiredService<ReadAzureSettingsStore>(), scope.ServiceProvider.GetRequiredService<LocalMongoHostCheck>(), provisioner);

    private sealed class FailingSaveStore(PowerLoomDbContext db) : LocalMongoSettingsStore(db)
    {
        public override Task SaveAsync(string vault, LocalMongoSettings settings, CancellationToken cancellation) => throw new InvalidOperationException("the settings could not be saved");
    }
}
