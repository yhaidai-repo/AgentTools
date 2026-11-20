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
