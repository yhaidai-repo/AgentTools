using Alba;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Infrastructure.Runner;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// A task reopened by a fast failure while its run's saga still exists must not be started again: the new AgentRunRequested would hit
// the saga's duplicate key and be dead-lettered. The agent id and task ids are this test's own; the saga rows are removed after each test.
[Collection(PowerLoomCollection.Name)]
public sealed class OpenAgentTasksSagaTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "saga-test-agent";
    private const string OtherAgent = "saga-test-agent-b";
    private const string Prefix = "saga-test-";
    private const string Reopened = Prefix + "reopened";
    private const string Fresh = Prefix + "fresh";

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_task_with_a_saga_row_is_neither_listed_counted_nor_found()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20), OpenTask(Fresh, minutesOld: 10)]);
        await InsertSagaRowAsync(Reopened);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal([Fresh], (await OpenAgentTasks.ListAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, [], int.MaxValue, CancellationToken.None)).Select(task => task.Id));
        Assert.Equal([Fresh], await OpenAgentTasks.IdsAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, CancellationToken.None));
        Assert.Equal(1, await OpenAgentTasks.CountAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, CancellationToken.None));
        Assert.Null(await OpenAgentTasks.FindAsync(db, Agent, [], DateTime.MinValue, Reopened, CancellationToken.None));
        Assert.True(await OpenAgentTasks.IsFinishingAsync(db, Reopened, DateTime.MinValue, CancellationToken.None));
        Assert.False(await OpenAgentTasks.IsFinishingAsync(db, Fresh, DateTime.MinValue, CancellationToken.None));
    }

    [Fact]
    public async Task The_task_is_listed_and_found_again_once_the_saga_row_is_gone()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened);
        await DeleteSagaRowAsync(Reopened);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal([Reopened], (await OpenAgentTasks.ListAsync(db, Agent, [], DateTime.MinValue, explicitRun: false, [], int.MaxValue, CancellationToken.None)).Select(task => task.Id));
        Assert.Equal(Reopened, (await OpenAgentTasks.FindAsync(db, Agent, [], DateTime.MinValue, Reopened, CancellationToken.None))?.Id);
        Assert.False(await OpenAgentTasks.IsFinishingAsync(db, Reopened, DateTime.MinValue, CancellationToken.None));
    }

    [Fact]
    public async Task Dispatch_leaves_the_task_open_while_its_saga_exists_and_starts_it_after()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened);

        await DispatchAsync(new DispatchAgent(Agent));

        Assert.Equal(ItemStatus.Open, (await LoadAsync(Reopened)).Status);

        await DeleteSagaRowAsync(Reopened);
        await DispatchAsync(new DispatchAgent(Agent));

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(Reopened)).Status);
    }

    [Fact]
    public async Task A_saga_row_older_than_the_live_window_does_not_hide_its_task_and_a_newer_one_does()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20), OpenTask(Fresh, minutesOld: 10)]);
        await InsertSagaRowAsync(Reopened, lastModified: DateTime.UtcNow.AddHours(-13));
        await InsertSagaRowAsync(Fresh, lastModified: DateTime.UtcNow.AddMinutes(-5));

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Assert.Equal([Reopened], await OpenAgentTasks.IdsAsync(db, Agent, [], DateTime.UtcNow.AddHours(-1), explicitRun: false, CancellationToken.None));
        Assert.False(await OpenAgentTasks.IsFinishingAsync(db, Reopened, DateTime.UtcNow.AddHours(-1), CancellationToken.None));
        Assert.True(await OpenAgentTasks.IsFinishingAsync(db, Fresh, DateTime.UtcNow.AddHours(-1), CancellationToken.None));
    }

    [Fact]
    public async Task Dispatch_removes_a_stale_saga_row_before_it_starts_the_task_and_leaves_a_fresh_one()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20), OpenTask(Fresh, minutesOld: 10)]);
        await InsertSagaRowAsync(Reopened, lastModified: DateTime.UtcNow.AddHours(-13));
        await InsertSagaRowAsync(Fresh, lastModified: DateTime.UtcNow.AddMinutes(-5));

        await DispatchAsync(new DispatchAgent(Agent));

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(Reopened)).Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(Fresh)).Status);
        Assert.True(await LastModifiedOfSagaAsync(Reopened) > DateTime.UtcNow.AddHours(-1));
        Assert.True(await LastModifiedOfSagaAsync(Fresh) < DateTime.UtcNow.AddMinutes(-1));
    }

    // The pass that skipped the task schedules the next one itself: no other message has to come after the saga ends.
    [Fact]
    public async Task A_dispatch_that_skipped_a_task_for_its_saga_dispatches_again_by_itself_and_starts_it_once_the_row_is_gone()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened);
        await DispatchAsync(new DispatchAgent(Agent));

        Assert.Equal(ItemStatus.Open, (await LoadAsync(Reopened)).Status);

        await DeleteSagaRowAsync(Reopened);
        await WaitUntilAsync(async () => (await LoadAsync(Reopened)).Status == ItemStatus.InProgress);
    }

    [Fact]
    public async Task A_pass_that_skipped_a_task_for_its_saga_schedules_one_recheck_and_each_recheck_one_more_until_the_cap()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened);

        var normal = await DispatchAsync(new DispatchAgent(Agent, Explicit: true));
        var second = await DispatchAsync(new DispatchAgent(Agent, Recheck: 1));
        var capped = await DispatchAsync(new DispatchAgent(Agent, Recheck: 3));

        Assert.Equal([new DispatchAgent(Agent, Explicit: false, Recheck: 1)], normal.Scheduled.MessagesOf<DispatchAgent>());
        Assert.Equal([new DispatchAgent(Agent, Recheck: 2)], second.Scheduled.MessagesOf<DispatchAgent>());
        Assert.Empty(capped.Scheduled.MessagesOf<DispatchAgent>());
    }

    [Fact]
    public async Task A_stale_saga_row_of_a_task_that_is_in_progress_is_not_deleted()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened, lastModified: DateTime.UtcNow.AddHours(-13));
        await SetStatusAsync(Reopened, "in-progress");

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await StaleAgentRunSagas.DeleteAsync(db, Reopened, DateTime.UtcNow.AddHours(-1), NullLogger.Instance, CancellationToken.None);

        Assert.True(await LastModifiedOfSagaAsync(Reopened) < DateTime.UtcNow.AddHours(-1));
    }

    // The failed run reopens its task before its saga ends; the run's end dispatches the agent again once the saga is gone.
    [Fact]
    public async Task The_end_of_a_run_that_reopened_its_task_dispatches_the_agent_again_and_the_task_starts()
    {
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        runner.BusyAnswers = 0;
        runner.Health = FakeRunnerClient.Unreachable;
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);

        var requestsBefore = RequestsFor(runner, Reopened);

        await DispatchAsync(new DispatchAgent(Agent));
        await WaitUntilAsync(() => Task.FromResult(RequestsFor(runner, Reopened) == requestsBefore + 1));
        await ReopenAsync(Reopened);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(null, RunOutcome.Failed, "failed fast")).ToUrl($"/api/agent-runs/{Reopened}/completed");
            scenario.StatusCodeShouldBe(202);
        });
        await WaitUntilAsync(async () => (await LoadAsync(Reopened)).Status == ItemStatus.InProgress && RequestsFor(runner, Reopened) == requestsBefore + 2);
    }

    // A flow may reassign the task while the run ends: the agent the task is assigned to by then is dispatched, not the saga's.
    [Fact]
    public async Task The_end_of_a_run_dispatches_the_agent_the_task_is_assigned_to_by_then()
    {
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        runner.BusyAnswers = 0;
        runner.Health = FakeRunnerClient.Unreachable;
        await SeedAgentAsync();
        await SeedAgentAsync(OtherAgent);
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await DispatchAsync(new DispatchAgent(Agent));
        await ReopenAsync(Reopened, $"agent:{OtherAgent}");

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(null, RunOutcome.Failed, "failed fast")).ToUrl($"/api/agent-runs/{Reopened}/completed");
            scenario.StatusCodeShouldBe(202);
        });
        await WaitUntilAsync(async () => (await LoadAsync(Reopened)).Status == ItemStatus.InProgress && runner.Requests.Any(request => request.TaskId == Reopened && request.AgentId == OtherAgent));
    }

    [Fact]
    public async Task Starting_the_task_by_name_says_the_previous_run_is_still_finishing()
    {
        await SeedAgentAsync();
        await SeedTasksAsync([OpenTask(Reopened, minutesOld: 20)]);
        await InsertSagaRowAsync(Reopened);

        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{Agent}/run");
            scenario.ConfigureHttpContext(context => context.Request.QueryString = new QueryString($"?taskId={Reopened}"));
            scenario.StatusCodeShouldBe(202);
        });
        var answer = result.ReadAsJson<DispatchedAgent>()!;

        Assert.Equal(0, answer.OpenTasks);
        Assert.Contains("still finishing", answer.Message);
    }

    // Only the dispatch's own result is asserted: the note rendering that follows a task change may meet a task another test deleted.
    private Task<ITrackedSession> DispatchAsync(DispatchAgent message)
    {
        return host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(TimeSpan.FromSeconds(30)).InvokeMessageAndWaitAsync(message);
    }

    private static LocalItem OpenTask(string id, int minutesOld) => new()
    {
        Id = id,
        Kind = ItemKinds.Research,
        Vault = PowerLoomHost.Vault,
        Title = id,
        Status = ItemStatus.Open,
        Assignee = $"agent:{Agent}",
        HeldBy = "[]",
        CreatedAt = DateTime.UtcNow.AddMinutes(-minutesOld),
        UpdatedAt = DateTime.UtcNow.AddMinutes(-minutesOld),
    };

    private Task SeedAgentAsync() => SeedAgentAsync(Agent);

    private async Task SeedAgentAsync(string agentId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{agentId}}}","label":"{{{agentId}}}","enabled":true,"waitFor":[],"model":{"provider":"anthropic","model":"m"}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({agentId}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedTasksAsync(IEnumerable<LocalItem> tasks)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.AddRange(tasks);
        await db.SaveChangesAsync();
    }

    private async Task InsertSagaRowAsync(string id, DateTime? lastModified = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"INSERT INTO powerloom.agentrunsaga_saga (id, body, last_modified) VALUES ({id}, '{{}}'::jsonb, {lastModified ?? DateTime.UtcNow})");
    }

    private async Task DeleteSagaRowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id = {id}");
    }

    private static int RequestsFor(FakeRunnerClient runner, string taskId) => runner.Requests.Count(request => request.TaskId == taskId);

    private async Task<DateTime> LastModifiedOfSagaAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.AgentRunSagaRows.Where(row => row.Id == id).Select(row => row.LastModified).SingleAsync();
    }

    private async Task SetStatusAsync(string id, string status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlRawAsync("UPDATE local_item SET status = {0}::item_status WHERE id = {1}", status, id);
    }

    private async Task ReopenAsync(string id, string? assignee = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"UPDATE local_item SET status = 'open', assignee = coalesce({assignee}, assignee) WHERE id = {id}");
    }

    private static async Task WaitUntilAsync(Func<Task<bool>> condition)
    {
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(30);

        while (!await condition() && DateTime.UtcNow < deadline)
            await Task.Delay(200);

        Assert.True(await condition(), "the condition was not met in time");
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id LIKE {Prefix + "%"}");
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Agent}, {OtherAgent})");
    }
}
