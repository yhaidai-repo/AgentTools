using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Features.Tasks.SetPriority.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// A task's own priority (user decision 2026-11-27): set when it is created or later, 1 to 5 or none; a closed task takes none.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskPriorityTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Prefix = "GT-PRIO-";

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_new_task_carries_the_priority_its_caller_sets_and_none_when_it_sets_none()
    {
        var prioritized = await host.Host.PostJson(Request() with { Priority = 2 }, "/api/tasks").Receive<CreatedTask>();
        var plain = await host.Host.PostJson(Request(), "/api/tasks").Receive<CreatedTask>();

        Assert.Equal((short?)2, (await LoadAsync(prioritized!.Id)).Priority);
        Assert.Null((await LoadAsync(plain!.Id)).Priority);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(6)]
    [InlineData(65_537)]
    public async Task A_new_task_with_a_priority_outside_1_to_5_is_refused(int priority)
    {
        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Request() with { Priority = priority }).ToUrl("/api/tasks");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Contains("Priority: 1 (highest) to 5", await refused.ReadAsTextAsync());
    }

    [Theory]
    [InlineData(ItemStatus.Open)]
    [InlineData(ItemStatus.InProgress)]
    [InlineData(ItemStatus.Blocked)]
    public async Task A_task_still_to_do_takes_a_priority_and_loses_it_again(ItemStatus status)
    {
        await SeedAsync(status);

        var set = await host.Host.Scenario(scenario => scenario.Put.Json(new SetTaskPriorityRequest(1)).ToUrl($"/api/tasks/{Prefix}1/priority"));
        var afterSet = (await LoadAsync($"{Prefix}1")).Priority;

        await host.Host.Scenario(scenario => scenario.Put.Json(new SetTaskPriorityRequest(null)).ToUrl($"/api/tasks/{Prefix}1/priority"));

        Assert.Equal(new PrioritizedTask($"{Prefix}1", null, 1), await set.ReadAsJsonAsync<PrioritizedTask>());
        Assert.Equal((short?)1, afterSet);
        Assert.Null((await LoadAsync($"{Prefix}1")).Priority);
    }

    [Theory]
    [InlineData(ItemStatus.Done)]
    [InlineData(ItemStatus.Cancelled)]
    [InlineData(ItemStatus.Deleted)]
    public async Task A_closed_task_is_refused(ItemStatus status)
    {
        await SeedAsync(status);

        await RefusedAsync($"{Prefix}1", 1, HttpStatusCode.Conflict);

        Assert.Null((await LoadAsync($"{Prefix}1")).Priority);
    }

    [Fact]
    public async Task A_priority_outside_1_to_5_a_human_task_and_an_unknown_id_are_refused()
    {
        await SeedAsync(ItemStatus.Open);
        await SeedAsync(ItemStatus.Open, id: $"{Prefix}human", assignee: "human");

        await RefusedAsync($"{Prefix}1", 6, HttpStatusCode.BadRequest);
        await RefusedAsync($"{Prefix}human", 1, HttpStatusCode.NotFound);
        await RefusedAsync($"{Prefix}missing", 1, HttpStatusCode.NotFound);

        Assert.Null((await LoadAsync($"{Prefix}1")).Priority);
    }

    private static CreateTaskRequest Request() => new(PowerLoomHost.Vault, "research", "Find out why", "Find out why", null, [], null);

    private async Task RefusedAsync(string id, int priority, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SetTaskPriorityRequest(priority)).ToUrl($"/api/tasks/{id}/priority");
            scenario.StatusCodeShouldBe(status);
        });
    }

    // Pinned to an agent that does not exist, so no dispatch of another test starts it.
    private async Task SeedAsync(ItemStatus status, string id = $"{Prefix}1", string assignee = "agent:priority-test-agent")
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = assignee, HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
    }
}
