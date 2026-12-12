using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Ado;

// Only what changed in ADO is read in full (fix plan P04, PA-45-1): the revision of the whole window is read first.
[Collection(PowerLoomCollection.Name)]
public sealed class ChangedWorkItemsTests(PowerLoomHost host)
{
    private const int Parent = 7_100_001;
    private const int Unchanged = 7_100_002;
    private const int Moved = 7_100_003;
    private const int Incomplete = 7_100_004;
    private const int InScope = 7_100_005;
    private const int New = 7_100_006;

    [Fact]
    public async Task Only_new_moved_incomplete_and_scope_items_are_read_in_full()
    {
        await SeedAsync();

        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;
        var ids = new[] { Unchanged, Moved, Incomplete, InScope, New };

        ado.WorkItems = [.. ids.Select(id => new AdoWorkItem(id, id == Moved ? 2 : 1, new Dictionary<string, JsonElement>()))];

        using var scope = host.Host.Services.CreateScope();
        var selected = await scope.ServiceProvider.GetRequiredService<ChangedWorkItems>().SelectAsync(ids, [InScope], ado, CancellationToken.None);

        Assert.Equal([Moved, Incomplete, InScope, New], selected);
    }

    [Fact]
    public async Task An_empty_window_asks_ado_for_nothing()
    {
        var ado = host.Host.Services.GetRequiredService<FakeAdoClientFactory>().Client;

        using var scope = host.Host.Services.CreateScope();

        Assert.Empty(await scope.ServiceProvider.GetRequiredService<ChangedWorkItems>().SelectAsync([], [], ado, CancellationToken.None));
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (db.WorkItems.Any(item => item.AdoId == Parent))
            return;

        db.WorkItems.Add(MirrorOf(Parent, null, complete: true));
        db.WorkItems.Add(MirrorOf(Unchanged, Parent, complete: true));
        db.WorkItems.Add(MirrorOf(Moved, Parent, complete: true));
        db.WorkItems.Add(MirrorOf(Incomplete, Parent, complete: false));
        db.WorkItems.Add(MirrorOf(InScope, Parent, complete: true));
        await db.SaveChangesAsync();
    }

    private static WorkItem MirrorOf(int id, int? parent, bool complete)
    {
        return new WorkItem
        {
            AdoId = id,
            Vault = PowerLoomHost.Vault,
            Type = "Product Backlog Item",
            Title = $"PBI {id}",
            AdoState = "Active",
            Rev = 1,
            ContentHash = "h",
            Skills = "[]",
            ConfluencePages = "[]",
            PipelineStatus = PipelineStatus.Development,
            ParentId = parent,
            ExtraFieldsMd = complete ? "" : null,
            AttachedFiles = complete ? "[]" : null,
            SyncedAt = DateTime.UtcNow,
        };
    }
}
