using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class BrowserArtefactsOwnerPrefixTests(PowerLoomHost host)
{
    private const int MeasuredPbi = 68102;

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

    [Theory]
    [InlineData("", 0)]
    [InlineData("flowdev-", 1)]
    public async Task Only_the_recordings_of_the_stacks_own_prefix_count_as_the_vaults_storage(string ownerPrefix, int ownStack)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var now = DateTime.UtcNow;
        var run = new AgentRun { PbiId = MeasuredPbi, Stage = "research", Outcome = RunOutcome.Success, StartedAt = now, EndedAt = now };
        var chat = $"powerloom-chat-prefix-{Guid.NewGuid():N}";
        string[] chats = [chat, "flowdev-" + chat];

        db.WorkItems.Add(new WorkItem { AdoId = MeasuredPbi, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "prefix", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = now, AdoChangedAt = now });
        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"insert into chat_browser_owner (owner, vault, expires_at) values ({chats[0]}, {PowerLoomHost.Vault}, {now}), ({chats[1]}, {PowerLoomHost.Vault}, {now})");

        try
        {
            var artefacts = new FixtureArtefacts();

            artefacts.Owners.AddRange([new OwnerArtefacts($"powerloom-run-{run.Id}", 1, now), new OwnerArtefacts($"flowdev-powerloom-run-{run.Id}", 20, now)]);
            artefacts.Owners.AddRange([new OwnerArtefacts(chats[0], 300, now), new OwnerArtefacts(chats[1], 4000, now)]);

            var cleaner = new BrowserArtefactsCleaner(db, artefacts, Options.Create(new BrowserServiceOptions { OwnerPrefix = ownerPrefix }));
            var size = await cleaner.MeasureAsync(PowerLoomHost.Vault, CancellationToken.None);

            Assert.Equal(new AreaSize(ownStack == 0 ? 301 : 4020), size);
            Assert.Empty(artefacts.Deletes);
        }
        finally
        {
            await db.Database.ExecuteSqlAsync($"delete from chat_browser_owner where owner = any({chats})");
            await db.AgentRuns.Where(row => row.PbiId == MeasuredPbi).ExecuteDeleteAsync();
            await db.WorkItems.Where(row => row.AdoId == MeasuredPbi).ExecuteDeleteAsync();
        }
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
