using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class BrowserArtefactsOwnerPrefixTests(PowerLoomHost host)
{
    [Theory]
    [InlineData("", "powerloom-run-")]
    [InlineData("flowdev-", "flowdev-powerloom-run-")]
    public async Task Only_the_runs_of_the_stacks_own_prefix_are_cleaned(string ownerPrefix, string ownedRunPrefix)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var runId = Random.Shared.NextInt64(900_000_000, 999_999_999);
        var now = DateTimeOffset.UtcNow;
        var old = now.AddDays(-30);
        var owned = ownedRunPrefix + runId;
        var otherStacks = new[] { "powerloom-run-", "flowdev-powerloom-run-" }.Where(prefix => prefix != ownedRunPrefix).Select(prefix => prefix + runId);
        var artefacts = new FixtureArtefacts();
        artefacts.Owners.Add(new OwnerArtefacts(owned, 42, old));
        artefacts.Owners.AddRange(otherStacks.Select(owner => new OwnerArtefacts(owner, 42, old)));
        var cleaner = new BrowserArtefactsCleaner(db, artefacts, Options.Create(new BrowserServiceOptions { OwnerPrefix = ownerPrefix }));

        var result = await cleaner.CleanAsync(new CleanupContext(PowerLoomHost.Vault, new CleanupSettings { DryRun = false, BrowserArtefactDays = 14 }, now), CancellationToken.None);

        Assert.Equal([owned], result.Actions.Select(action => action.Target));
        Assert.Equal([owned], artefacts.Deletes);
    }

    private sealed class FixtureArtefacts : IBrowserArtefacts
    {
        public bool IsConfigured => true;

        public List<OwnerArtefacts> Owners { get; } = [];

        public List<string> Deletes { get; } = [];

        public Task<IReadOnlyList<OwnerArtefacts>?> ListOwnersAsync(CancellationToken cancellation) => Task.FromResult<IReadOnlyList<OwnerArtefacts>?>(Owners);

        public Task<DeletedArtefacts?> DeleteOwnerAsync(string owner, bool dryRun, CancellationToken cancellation)
        {
            Deletes.Add(owner);

            return Task.FromResult<DeletedArtefacts?>(new DeletedArtefacts(owner, 1, 42, dryRun));
        }
    }
}
