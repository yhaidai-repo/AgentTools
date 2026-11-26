using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// KI-032: a task the runner handed back unstarted was dispatched again at once, thousands of times, and every start left a timeout
// that later clashed on the saga row and was dead-lettered. The agent and task ids are this test's own; their rows are removed
// after each test.
[Collection(PowerLoomCollection.Name)]
public sealed class AgentRunSagaRepeatTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "saga-repeat-agent";
    private const string Prefix = "saga-repeat-";
    private const int TimeoutMinutes = 60;
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_repeated_request_while_the_run_is_open_schedules_no_second_timeout_and_keeps_the_attempt()
    {
        var taskId = Prefix + "repeat";
        var first = await InvokeAsync(Requested(taskId));
        var attempt = await AttemptOfSagaAsync(taskId);
        var repeats = new List<ITrackedSession>();

        for (var request = 0; request < 10; request++)
        {
            repeats.Add(await InvokeAsync(Requested(taskId)));
        }

        Assert.Single(first.Scheduled.MessagesOf<AgentRunTimedOut>());
        Assert.All(repeats, repeat => Assert.Empty(repeat.Scheduled.MessagesOf<AgentRunTimedOut>()));
        Assert.Equal(attempt, await AttemptOfSagaAsync(taskId));
        Assert.Equal(0, await DeadLettersOfAsync(taskId));
    }

    [Fact]
    public async Task A_burst_of_stale_timeouts_on_an_open_run_never_writes_the_saga_row_and_leaves_no_dead_letters()
    {
        var taskId = Prefix + "burst";

        await InvokeAsync(Requested(taskId));

        var attempt = await AttemptOfSagaAsync(taskId);
        var version = await VersionOfSagaAsync(taskId);

        await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(context => PublishStaleTimeoutsAsync(context, taskId, 40));

        Assert.Equal(attempt, await AttemptOfSagaAsync(taskId));
        Assert.Equal(version, await VersionOfSagaAsync(taskId));
        Assert.Equal(0, await DeadLettersOfAsync(taskId));
    }

    // The current run's timeout clashes with other writes to the saga row: it is retried on the reloaded row, never discarded.
    [Fact]
    public async Task A_current_timeout_that_clashes_on_the_saga_row_is_retried_and_still_ends_the_run()
    {
        var taskId = Prefix + "clash";

        await SeedAgentAsync();
        await SeedInProgressTaskAsync(taskId);
        await InvokeAsync(Requested(taskId));

        var attempt = Guid.Parse((await AttemptOfSagaAsync(taskId))!);

        await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(context => PublishClashingDueTimeoutsAsync(context, taskId, attempt));

        Assert.False(await SagaExistsAsync(taskId));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(taskId)).Status);
        Assert.StartsWith("[\"Timed out: ", (await LoadTaskAsync(taskId)).HeldBy);
        Assert.Equal(0, await DeadLettersOfAsync(taskId));
    }

    [Fact]
    public async Task The_current_timeout_still_ends_the_run_while_stale_ones_clash_with_it()
    {
        var taskId = Prefix + "current";

        await SeedAgentAsync();
        await SeedInProgressTaskAsync(taskId);
        await InvokeAsync(Requested(taskId));

        var attempt = Guid.Parse((await AttemptOfSagaAsync(taskId))!);

        await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(context => PublishStaleAndCurrentTimeoutsAsync(context, taskId, attempt));

        Assert.False(await SagaExistsAsync(taskId));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(taskId)).Status);
        Assert.Equal(0, await DeadLettersOfAsync(taskId));
    }

    [Fact]
    public async Task A_start_the_runner_refused_ends_the_run_without_dispatching_the_task_again()
    {
        var taskId = Prefix + "refused";
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        runner.BusyAnswers = 0;
        runner.Health = FakeRunnerClient.Unreachable;
        await SeedAgentAsync();
        await SeedInProgressTaskAsync(taskId);
        await InvokeAsync(Requested(taskId));
        await ReopenAsync(taskId);

        var completed = await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new CompletedRunRequest(null, RunOutcome.Aborted, "the task was not started (its held reasons say why)")).ToUrl($"/api/agent-runs/{taskId}/completed");
            scenario.StatusCodeShouldBe(202);
        }));

        Assert.Single(completed.Executed.MessagesOf<AgentRunCompleted>());
        Assert.Empty(completed.Scheduled.MessagesOf<DispatchAgent>());
        Assert.False(await SagaExistsAsync(taskId));
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(taskId)).Status);
    }

    private static AgentRunRequested Requested(string taskId) => new(taskId, Agent, null, PowerLoomHost.Vault, TimeoutMinutes);

    private Task<ITrackedSession> InvokeAsync(AgentRunRequested message)
    {
        return host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).InvokeMessageAndWaitAsync(message);
    }

    private static async Task PublishStaleTimeoutsAsync(IMessageContext context, string taskId, int count)
    {
        for (var timeout = 0; timeout < count; timeout++)
        {
            await context.PublishAsync(new AgentRunTimedOut(taskId, Guid.NewGuid()));
        }
    }

    private static async Task PublishStaleAndCurrentTimeoutsAsync(IMessageContext context, string taskId, Guid attempt)
    {
        await PublishStaleTimeoutsAsync(context, taskId, 20);
        await context.PublishAsync(new AgentRunTimedOut(taskId, attempt));
    }

    // Messages that reach the saga itself, all at once: they load the same row version, so the current one clashes with the others.
    private static async Task PublishClashingDueTimeoutsAsync(IMessageContext context, string taskId, Guid attempt)
    {
        for (var timeout = 0; timeout < 10; timeout++)
        {
            await context.PublishAsync(new AgentRunTimeoutDue(taskId, Guid.NewGuid()));
        }

        await context.PublishAsync(new AgentRunTimeoutDue(taskId, attempt));
    }

    private async Task<int> VersionOfSagaAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Database.SqlQuery<int>($"SELECT version AS \"Value\" FROM powerloom.agentrunsaga_saga WHERE id = {taskId}").SingleAsync();
    }

    private async Task SeedAgentAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{Agent}}}","label":"{{{Agent}}}","enabled":true,"waitFor":[],"model":{"provider":"anthropic","model":"m"}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedInProgressTaskAsync(string taskId)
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
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync();
    }

    private async Task ReopenAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"UPDATE local_item SET status = 'open' WHERE id = {taskId}");
    }

    private async Task<string?> AttemptOfSagaAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.Database.SqlQuery<string?>($"SELECT body->>'Attempt' AS \"Value\" FROM powerloom.agentrunsaga_saga WHERE id = {taskId}").SingleOrDefaultAsync();
    }

    private async Task<bool> SagaExistsAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRunSagaRows.AnyAsync(row => row.Id == taskId);
    }

    private async Task<int> DeadLettersOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pattern = $"%{taskId}%";

        return await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM powerloom.wolverine_dead_letters WHERE exception_message LIKE {pattern}").SingleAsync();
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
        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.wolverine_dead_letters WHERE exception_message LIKE {"%" + pattern}");
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
    }
}
