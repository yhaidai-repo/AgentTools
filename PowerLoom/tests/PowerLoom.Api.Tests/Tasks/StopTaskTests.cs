using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Tasks.StopTask;
using PowerLoom.Features.Tasks.StopTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Net;

namespace PowerLoom.Api.Tests.Tasks;

// Stop on a running run (user decision 2026-10-26): the runner is asked to stop that task's run; any other task is refused.
[Collection(PowerLoomCollection.Name)]
public sealed class StopTaskTests(PowerLoomHost host)
{
    private FakeRunnerClient Runner => host.Host.Services.GetRequiredService<FakeRunnerClient>();

    [Fact]
    public async Task The_running_task_is_stopped_and_one_that_isn_t_running_is_refused()
    {
        Runner.Running = "T-STOP-1";

        var stopped = await host.Host.Scenario(scenario => scenario.Post.Url("/api/tasks/T-STOP-1/stop"));
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url("/api/tasks/T-STOP-2/stop");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });
        Runner.Running = null;

        Assert.Equal("T-STOP-1", (await stopped.ReadAsJsonAsync<StoppedTask>())!.TaskId);
        Assert.Equal(["T-STOP-1", "T-STOP-2"], Runner.Stops.Where(id => id.StartsWith("T-STOP-")));
    }

    // Bug 9000020: the runner holds a claimed task through its checks before a run starts (a start the daily budget refuses), and its
    // stop ends no run there. The task is blocked at once instead of going back to open for the dispatch to claim again; a task
    // with a run in progress is left to that run's own end.
    [Fact]
    public async Task A_task_the_runner_holds_before_its_run_starts_is_blocked_and_one_with_a_run_is_left_to_the_run()
    {
        await SeedTaskAsync("AT-9201", withRun: false);
        await SeedTaskAsync("AT-9202", withRun: true);
        Runner.RunningTasks.UnionWith(["AT-9201", "AT-9202"]);

        var waiting = await host.Host.Scenario(scenario => scenario.Post.Url("/api/tasks/AT-9201/stop"));
        var running = await host.Host.Scenario(scenario => scenario.Post.Url("/api/tasks/AT-9202/stop"));
        Runner.RunningTasks.ExceptWith(["AT-9201", "AT-9202"]);

        var freed = await LoadTaskAsync("AT-9201");

        Assert.Equal(("AT-9201", "AT-9202"), ((await waiting.ReadAsJsonAsync<StoppedTask>())!.TaskId, (await running.ReadAsJsonAsync<StoppedTask>())!.TaskId));
        Assert.Equal(ItemStatus.Blocked, freed.Status);
        Assert.Contains(OrphanedTaskStop.NoRunReason, freed.HeldBy);
        Assert.Equal(ItemStatus.InProgress, (await LoadTaskAsync("AT-9202")).Status);
    }

    private async Task SeedTaskAsync(string id, bool withRun)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Planning, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.InProgress, Assignee = "agent:*", HeldBy = "[]" });
        await db.SaveChangesAsync();

        if (withRun)
        {
            db.AgentRuns.Add(new AgentRun { ItemId = id, Stage = "planning", Outcome = RunOutcome.Running, StartedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }
}
