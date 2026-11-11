using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Pbis.Close.Models;
using PowerLoom.Features.Pbis.Create.Models;
using PowerLoom.Features.Pbis.Delete.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Pbis;

// Work items nest to any depth (plan AB, user 2026-11-11): a child of a child stays where it is put, and what acts on a PBI's
// children acts on every level below it.
[Collection(PowerLoomCollection.Name)]
public sealed class NestedWorkItemTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_child_of_a_child_stays_under_its_own_parent_and_the_tree_lists_deepest_first()
    {
        var (top, child, grandchild, deepest) = await CreateChainAsync();

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal([(int?)null, top, child, grandchild], await ParentsAsync(top, child, grandchild, deepest));
        Assert.Equal([deepest, grandchild, child], await PbiChildren.DescendantIdsAsync(db, top, CancellationToken.None));
        Assert.Equal([deepest], await PbiChildren.DescendantIdsAsync(db, grandchild, CancellationToken.None));
        Assert.Equal(PowerLoomHost.Vault, (await PbiChildren.FindAsync(db, deepest, CancellationToken.None))!.Vault);
    }

    [Fact]
    public async Task Closing_a_pbi_closes_the_children_at_every_level()
    {
        var (top, child, grandchild, deepest) = await CreateChainAsync();

        var closed = await host.Host.PostJson(new PbiIdsRequest([top], null), "/api/pbis/close").Receive<ClosedPbis>();

        Assert.Equal([$"PBI-{top} closed; 3 child item(s) closed."], closed!.Done);
        Assert.All(await StatusesAsync(top, child, grandchild, deepest), status => Assert.Equal(PipelineStatus.Closed, status));
    }

    [Fact]
    public async Task Deleting_a_pbi_deletes_every_level_below_it_deepest_first()
    {
        var (top, child, grandchild, deepest) = await CreateChainAsync();

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Json(new DeleteRequest([top])).ToUrl("/api/pbis");
            scenario.StatusCodeShouldBeOk();
        });

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Empty(await db.WorkItems.AsNoTracking().Where(row => new[] { top, child, grandchild, deepest }.Contains(row.AdoId)).ToListAsync());
    }

    [Fact]
    public async Task A_parent_cycle_lists_each_item_once_never_the_pbi_itself_and_deleting_it_deletes_them_all()
    {
        var (top, child, grandchild, deepest) = await CreateChainAsync();

        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await db.Database.ExecuteSqlAsync($"UPDATE work_item SET parent_id = {deepest} WHERE ado_id = {top}");

            Assert.Equal([child, grandchild, deepest], (await PbiChildren.DescendantIdsAsync(db, top, CancellationToken.None)).Order());
        }

        await host.Host.Scenario(scenario =>
        {
            scenario.Delete.Json(new DeleteRequest([top])).ToUrl("/api/pbis");
            scenario.StatusCodeShouldBeOk();
        });

        using var check = host.Host.Services.CreateScope();

        Assert.Empty(await check.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => new[] { top, child, grandchild, deepest }.Contains(row.AdoId)).ToListAsync());
    }

    private async Task<(int Top, int Child, int Grandchild, int Deepest)> CreateChainAsync()
    {
        var top = await CreateAsync(new CreatePbiRequest(PowerLoomHost.Vault, "Top", null, null, "Do it", null, null, null));
        var child = await CreateAsync(new CreatePbiRequest(null, "Child", "Task", 3, null, null, top, "cli"));
        var grandchild = await CreateAsync(new CreatePbiRequest(null, "Grandchild", "Task", 3, null, null, child, "cli"));
        var deepest = await CreateAsync(new CreatePbiRequest(null, "Deepest", "Task", 3, null, null, grandchild, "cli"));

        return (top, child, grandchild, deepest);
    }

    private async Task<int> CreateAsync(CreatePbiRequest request)
    {
        return (await host.Host.PostJson(request, "/api/pbis").Receive<CreatedPbi>())!.AdoId;
    }

    private async Task<List<int?>> ParentsAsync(params int[] ids)
    {
        using var scope = host.Host.Services.CreateScope();
        var rows = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => ids.Contains(row.AdoId)).ToListAsync();

        return ids.Select(id => rows.Single(row => row.AdoId == id).ParentId).ToList();
    }

    private async Task<List<PipelineStatus>> StatusesAsync(params int[] ids)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => ids.Contains(row.AdoId)).Select(row => row.PipelineStatus).ToListAsync();
    }
}
