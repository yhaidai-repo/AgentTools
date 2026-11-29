using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Tasks.EditTask.Models;
using PowerLoom.Features.Tasks.RerunTasks.Models;
using PowerLoom.Features.Tasks.StopTask;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;
using RunRow = PowerLoom.Persistence.Entities.AgentRun;

namespace PowerLoom.Api.Tests.Tasks;

// FR-140: a task left in progress by a run that died before its agent started. The runner's failed callback ends it, and Stop
// frees one that nothing runs. The agent and task ids are this test's own; their rows are removed after each test.
[Collection(PowerLoomCollection.Name)]
public sealed class StuckTaskRecoveryTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "stuck-task-agent";
    private const string Prefix = "stuck-task-";
    private const string Error = "git fetch origin dev: TLS connect error";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private FakeRunnerClient Runner => host.Host.Services.GetRequiredService<FakeRunnerClient>();

    public async Task InitializeAsync()
    {
        await RemoveSeededRowsAsync();
        await SeedAgentAsync();
    }

    public async Task DisposeAsync()
    {
        Runner.Running = null;
        Runner.StopError = null;
        Runner.BusyAnswers = 0;
        await RemoveSeededRowsAsync();
    }

    [Fact]
    public async Task A_runner_that_failed_without_ending_the_task_counts_an_attempt_and_the_task_is_open_again()
    {
        var taskId = Prefix + "failed";

        await SeedInProgressTaskAsync(taskId, attempts: 0);
        await InvokeAsync(Requested(taskId));

        var reported = await ReportFailureAsync(taskId);
        var task = await LoadTaskAsync(taskId);

        Assert.Equal((ItemStatus.Open, 1), (task.Status, task.Attempts));
        Assert.Single(reported.Scheduled.MessagesOf<DispatchAgent>());
        Assert.False(await SagaExistsAsync(taskId));
    }

    [Fact]
    public async Task The_last_allowed_failure_of_the_runner_blocks_the_task_with_the_error()
    {
        var taskId = Prefix + "blocked";

        await SeedInProgressTaskAsync(taskId, attempts: 1);
        await InvokeAsync(Requested(taskId));
        await ReportFailureAsync(taskId);

        var task = await LoadTaskAsync(taskId);

        Assert.Equal((ItemStatus.Blocked, 2), (task.Status, task.Attempts));
        Assert.Contains(Error, task.HeldBy);
    }

    [Fact]
    public async Task Stop_blocks_a_task_whose_accepted_run_the_runner_lost_and_ends_its_run_and_saga()
    {
        var taskId = Prefix + "orphan";

        await SeedInProgressTaskAsync(taskId, attempts: 0);
        await InvokeAsync(Requested(taskId));
        await SeedRunningRunAsync(taskId);
        await StopAsync(taskId);

        var task = await LoadTaskAsync(taskId);
        var run = await LoadRunAsync(taskId);

        Assert.Equal((ItemStatus.Blocked, HeldBy(OrphanedTaskStop.NoRunReason), 0), (task.Status, task.HeldBy, task.Attempts));
        Assert.Equal((RunOutcome.Aborted, OrphanedTaskStop.NoRunReason), (run.Outcome, run.Error));
        Assert.NotNull(run.EndedAt);
        Assert.False(await SagaExistsAsync(taskId));
    }

    [Fact]
    public async Task Stop_cancels_a_start_the_runner_has_not_accepted_and_says_so()
    {
        var taskId = Prefix + "queued";

        Runner.BusyAnswers = int.MaxValue;
        await SeedInProgressTaskAsync(taskId, attempts: 0);
        await InvokeAsync(Requested(taskId));
        await StopAsync(taskId);

        var task = await LoadTaskAsync(taskId);

        Assert.Equal((ItemStatus.Blocked, HeldBy(OrphanedTaskStop.QueuedStartReason)), (task.Status, task.HeldBy));
        Assert.False(await SagaExistsAsync(taskId));
    }

    [Fact]
    public async Task Stop_of_a_task_without_a_run_saga_says_no_run_was_active()
    {
        var taskId = Prefix + "no-saga";

        await SeedInProgressTaskAsync(taskId, attempts: 0);
        await StopAsync(taskId);

        Assert.Equal(HeldBy(OrphanedTaskStop.NoRunReason), (await LoadTaskAsync(taskId)).HeldBy);
    }

    [Fact]
    public async Task A_failed_task_is_handed_out_again_only_after_its_delay_unless_a_person_asks()
    {
        var fresh = Prefix + "backoff-fresh";
        var due = Prefix + "backoff-due";
        var longer = Prefix + "backoff-longer";

        await SeedFailedTaskAsync(fresh, attempts: 1, failedAgo: TimeSpan.FromSeconds(5));
        await SeedFailedTaskAsync(due, attempts: 1, failedAgo: TimeSpan.FromSeconds(40));
        await SeedFailedTaskAsync(longer, attempts: 2, failedAgo: TimeSpan.FromSeconds(40));

        Assert.Equal([due], await DispatchableAsync(explicitRun: false));
        Assert.Equal([due, fresh, longer], (await DispatchableAsync(explicitRun: true)).Order());
    }

    [Fact]
    public async Task Stop_frees_a_task_without_a_run_saga_while_the_runner_does_not_answer()
    {
        var taskId = Prefix + "unreachable";

        await SeedInProgressTaskAsync(taskId, attempts: 0);
        Runner.StopError = new HttpRequestException("connection refused");
        await StopAsync(taskId);

        Assert.Equal(ItemStatus.Blocked, (await LoadTaskAsync(taskId)).Status);
    }

    [Fact]
    public async Task Stop_leaves_a_task_with_a_run_saga_alone_while_the_runner_does_not_answer()
    {
        var taskId = Prefix + "silent";

        await SeedInProgressTaskAsync(taskId, attempts: 0);
        await InvokeAsync(Requested(taskId));
        Runner.StopError = new HttpRequestException("connection refused");
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"/api/tasks/{taskId}/stop");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadGateway);
        });

        Assert.Equal(ItemStatus.InProgress, (await LoadTaskAsync(taskId)).Status);
        Assert.True(await SagaExistsAsync(taskId));
    }

    [Fact]
    public async Task Edit_and_Re_run_of_a_task_in_progress_point_to_Stop()
    {
        var taskId = Prefix + "messages";

        await SeedInProgressTaskAsync(taskId, attempts: 0);

        var edit = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new EditTaskRequest(null, "New title", "New text")).ToUrl($"/api/tasks/{taskId}");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });
        var rerun = await host.Host.Scenario(scenario => scenario.Post.Json(new RerunRequest([new TaskRef(null, taskId)])).ToUrl("/api/tasks/rerun"));

        Assert.Contains("Stop also frees it when no run is active", await edit.ReadAsTextAsync());
        Assert.Contains("Stop also frees it when no run is active", Assert.Single((await rerun.ReadAsJsonAsync<RerunResult>())!.Refused));
    }

    private static string HeldBy(string reason) => $"[\"{reason}\"]";

    private Task StopAsync(string taskId) => host.Host.Scenario(scenario => scenario.Post.Url($"/api/tasks/{taskId}/stop"));

    private async Task SeedFailedTaskAsync(string taskId, int attempts, TimeSpan failedAgo)
    {
        await SeedInProgressTaskAsync(taskId, attempts);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var failedAt = DateTime.UtcNow - failedAgo;

        await db.LocalItems.Where(item => item.Id == taskId)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Open).SetProperty(item => item.UpdatedAt, failedAt));
    }

    private async Task<List<string>> DispatchableAsync(bool explicitRun)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await OpenAgentTasks.IdsAsync(db, Agent, [], DateTime.UtcNow, explicitRun, CancellationToken.None);
    }

    private static AgentRunRequested Requested(string taskId) => new(taskId, Agent, null, PowerLoomHost.Vault, 60);

    private Task<ITrackedSession> InvokeAsync(AgentRunRequested message)
    {
        return host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).InvokeMessageAndWaitAsync(message);
    }

    private Task<ITrackedSession> ReportFailureAsync(string taskId)
    {
        return host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(null, RunOutcome.Failed, Error)).ToUrl($"/api/agent-runs/{taskId}/completed");
            scenario.StatusCodeShouldBe(202);
        }));
    }

    private async Task SeedAgentAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{Agent}}}","label":"{{{Agent}}}","enabled":true,"waitFor":[],"options":{"maxFailures":2},"model":{"provider":"anthropic","model":"m"}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedInProgressTaskAsync(string taskId, int attempts)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem
        {
            Id = taskId,
            Kind = ItemKinds.Research,
            Vault = PowerLoomHost.Vault,
            Title = taskId,
            Status = ItemStatus.InProgress,
            Assignee = $"agent:{Agent}",
            HeldBy = "[]",
            Attempts = attempts,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync();
    }

    private async Task SeedRunningRunAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AgentRuns.Add(new RunRow { Stage = Agent, ItemId = taskId, Outcome = RunOutcome.Running, Model = "m", StartedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task<RunRow> LoadRunAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().SingleAsync(run => run.ItemId == taskId);
    }

    private async Task<bool> SagaExistsAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRunSagaRows.AnyAsync(row => row.Id == taskId);
    }

    private async Task<LocalItem> LoadTaskAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pattern = Prefix + "%";

        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id LIKE {pattern}");
        await db.AgentRuns.Where(run => run.ItemId!.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
    }
}
