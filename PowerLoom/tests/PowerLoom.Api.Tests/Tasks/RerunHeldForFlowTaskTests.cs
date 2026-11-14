using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.RerunTasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Tasks;

// A task created for a flow (New task → Create and run) waits blocked for that flow; re-run must not release its hold.
[Collection(PowerLoomCollection.Name)]
public sealed class RerunHeldForFlowTaskTests(PowerLoomHost host)
{
    private const string HeldId = "RT-HELD-1";
    private const string BlockedId = "RT-HELD-2";
    private const string FlowId = "rerun-held-flow";
    private const string Hold = """["Waits for its flow Rerun held to start."]""";

    [Fact]
    public async Task A_task_waiting_for_its_flow_is_refused_with_a_conflict_and_an_ordinary_blocked_task_reruns()
    {
        await SeedAsync();

        var refused = await RerunDirectlyAsync(HeldId);
        var rerun = await RerunAsync();
        var items = await LoadItemsAsync();

        Assert.Equal((409, $"{HeldId} waits for flow {FlowId}; run it from that flow's Run popover."), (refused.Problem!.Status, refused.Problem.Detail));
        Assert.Equal([BlockedId], rerun.Reopened);
        Assert.Equal([$"{HeldId} waits for flow {FlowId}; run it from that flow's Run popover."], rerun.Refused);
        Assert.Equal((ItemStatus.Blocked, Hold, FlowId), (items[HeldId].Status, items[HeldId].HeldBy, FlowTasks.HeldForOf(items[HeldId].Data)));
        Assert.Equal((ItemStatus.Open, "[]"), (items[BlockedId].Status, items[BlockedId].HeldBy));
    }

    private async Task<Outcome<string>> RerunDirectlyAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await TaskRerun.RerunAsync(db, null, id, startOver: false, CancellationToken.None);
    }

    private async Task<RerunResult> RerunAsync()
    {
        RerunResult? rerun = null;

        // Waits for the item change the re-run publishes, so none spills into the next test's tracking.
        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => rerun = await host.Host.PostJson(new RerunRequest([new TaskRef(null, HeldId), new TaskRef(null, BlockedId)]), "/api/tasks/rerun").Receive<RerunResult>()));

        return rerun!;
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(Task(HeldId, $$"""{"{{FlowTasks.HeldFor}}":"{{FlowId}}"}""", Hold));
        db.LocalItems.Add(Task(BlockedId, null, """["A check failed."]"""));
        await db.SaveChangesAsync();
    }

    private static LocalItem Task(string id, string? data, string heldBy) =>
        new() { Id = id, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Blocked, Assignee = "agent:*", Data = data, HeldBy = heldBy };

    private async Task<Dictionary<string, LocalItem>> LoadItemsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.Id == HeldId || item.Id == BlockedId).ToDictionaryAsync(item => item.Id);
    }
}
