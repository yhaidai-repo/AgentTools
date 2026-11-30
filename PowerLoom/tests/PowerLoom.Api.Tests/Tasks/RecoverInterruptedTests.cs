using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Tasks.RecoverInterrupted.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Tasks;

// The agent-runner's start recovers what the stopped runner left (single write API, stage 2): its runs fail visibly and their tasks
// go back to open with the reason; a task the runner is running now keeps its run; a repeat finds nothing.
[Collection(PowerLoomCollection.Name)]
public sealed class RecoverInterruptedTests(PowerLoomHost host)
{
    private const string Reason = "Interrupted: the agent-runner stopped during the run";
    private const string LimitReason = "ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC";

    [Fact]
    public async Task Runs_left_running_fail_and_their_tasks_open_again_except_the_task_running_now()
    {
        var seed = new StatusEndpointSeed(host, 64121);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress);
        await seed.AddTaskAsync("002", ItemStatus.InProgress);

        var stale = await seed.AddRunAsync("001");
        var live = await seed.AddRunAsync("002");
        var recovered = await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds = new[] { seed.Id("002") } });
        var repeated = await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds = new[] { seed.Id("002") } });
        var task = await seed.LoadTaskAsync("001");
        var history = (await seed.HistoryAsync(seed.Id("001"))).Single();

        Assert.Equal([seed.Id("001")], recovered.TaskIds.Where(id => id.StartsWith("AT-64121-")));
        Assert.Contains(stale, recovered.FailedRunIds);
        Assert.DoesNotContain(live, recovered.FailedRunIds);
        Assert.DoesNotContain(seed.Id("001"), repeated.TaskIds);
        Assert.Equal((ItemStatus.Open, $"[\"{Reason}\"]"), (task.Status, task.HeldBy));
        Assert.Equal(("agent-runner", null), (history.Actor, history.RunId));
        Assert.Equal((RunOutcome.Failed, Reason, RunOutcome.Running), (await RunAsync(stale), await ErrorAsync(stale), await RunAsync(live)));
        Assert.Equal(ItemStatus.InProgress, (await seed.LoadTaskAsync("002")).Status);
    }

    // The stopped runner never started it, so nothing of it ran: no hold to show, and the attempts it had stay what they were.
    [Fact]
    public async Task A_task_claimed_before_its_run_began_goes_back_to_open_with_no_hold_and_the_same_attempts()
    {
        var seed = new StatusEndpointSeed(host, 64123);

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.InProgress, attempts: 1);

        var recovered = await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds = Array.Empty<string>() });
        var task = await seed.LoadTaskAsync("001");

        Assert.Contains(seed.Id("001"), recovered.TaskIds);
        Assert.Equal((ItemStatus.Open, "[]", 1), (task.Status, task.HeldBy, task.Attempts));

        await seed.RemoveAsync();
    }

    // The first version of the recovery held the tasks it reopened whether or not they had run (VR-006 and VR-007 stayed held for days).
    [Fact]
    public async Task The_repair_clears_the_interrupted_reason_only_from_open_tasks_that_never_had_a_run()
    {
        var seed = new StatusEndpointSeed(host, 64124);
        var held = $"[\"{Reason}\"]";
        var heldAndLimited = $"[\"{Reason}\", \"{LimitReason}\"]";

        await seed.SeedPbiAsync();
        await seed.AddTaskAsync("001", ItemStatus.Open, held);
        await seed.AddTaskAsync("002", ItemStatus.Open, held);
        await seed.AddTaskAsync("003", ItemStatus.Open, heldAndLimited);
        await seed.AddTaskAsync("004", ItemStatus.Open, "[\"Waiting for Q-1\"]");
        await seed.AddRunAsync("002", RunOutcome.Failed);

        var recovered = await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds = Array.Empty<string>() });
        var repeated = await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds = Array.Empty<string>() });

        Assert.Equal("[]", (await seed.LoadTaskAsync("001")).HeldBy);
        Assert.Equal(held, (await seed.LoadTaskAsync("002")).HeldBy);
        Assert.Equal($"[\"{LimitReason}\"]", (await seed.LoadTaskAsync("003")).HeldBy);
        Assert.Equal("[\"Waiting for Q-1\"]", (await seed.LoadTaskAsync("004")).HeldBy);
        Assert.DoesNotContain(recovered.TaskIds, id => id.StartsWith("AT-64124-"));
        Assert.DoesNotContain(repeated.TaskIds, id => id.StartsWith("AT-64124-"));

        await seed.RemoveAsync();
    }

    private async Task<RunOutcome> RunAsync(long runId)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().SingleAsync(run => run.Id == runId)).Outcome;
    }

    private async Task<string?> ErrorAsync(long runId)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().SingleAsync(run => run.Id == runId)).Error;
    }
}
