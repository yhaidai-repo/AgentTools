using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Persistence;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Drafts;

[Collection(PowerLoomCollection.Name)]
public sealed class DraftVaultBoundaryTests(PowerLoomHost host)
{
    // A draft holds an agent only while a merge task for it is open in the same vault (user decision 2026-11-11).
    [Fact]
    public async Task S2_02_Only_an_open_merge_task_in_the_same_vault_holds_an_agent_for_a_draft()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        const int id = 980122;
        const string vault = "stuck-boundary";
        const string name = "same-name-stuck-boundary";
        db.Vaults.Add(new Vault { Name = vault, Features = "{}" });
        ReviewFixSeed.Pbi(db, id, vault);
        ReviewFixSeed.Capture(db, id, name);
        var task = ReviewFixSeed.Item(db, "DT-boundary-001", vault, ItemKinds.Design, id);
        await db.SaveChangesAsync();

        // No merge task at all: the unmerged draft shows in the PBI note, but holds nothing.
        Assert.Empty(await TaskValidation.ValidateAsync(db, task, "design", [TaskValidation.Drafts], true, CancellationToken.None));

        var other = ReviewFixSeed.Item(db, "WT-boundary-001", PowerLoomHost.Vault);
        other.Data = $$"""{"draft":"{{name}}"}""";
        await db.SaveChangesAsync();

        // An open merge task of another vault is not this vault's.
        Assert.Empty(await TaskValidation.ValidateAsync(db, task, "design", [TaskValidation.Drafts], true, CancellationToken.None));

        var local = ReviewFixSeed.Item(db, "WT-boundary-002", vault);
        local.Data = other.Data;
        await db.SaveChangesAsync();

        Assert.Single(await TaskValidation.ValidateAsync(db, task, "design", [TaskValidation.Drafts], true, CancellationToken.None));

        local.Status = ItemStatus.InProgress;
        await db.SaveChangesAsync();

        Assert.Single(await TaskValidation.ValidateAsync(db, task, "design", [TaskValidation.Drafts], true, CancellationToken.None));

        local.Status = ItemStatus.Blocked;
        await db.SaveChangesAsync();

        Assert.Empty(await TaskValidation.ValidateAsync(db, task, "design", [TaskValidation.Drafts], true, CancellationToken.None));
    }
}
