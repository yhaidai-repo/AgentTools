using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Completed.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// The agent-runner refuses a start while runs in progress reserve the agent's daily budget (the vault review of one vault ran,
// the next vault's review was refused and then waited for the next day). A run that ends releases its reservation, so the agent's
// tasks held for it are dispatched again; a task held because the spend reached the budget is not.
[Collection(PowerLoomCollection.Name)]
public sealed class BudgetHeldRedispatchTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "budget-redispatch-agent";
    private const string Prefix = "budget-redispatch-";
    private const string ReservedHold = "budget: Waiting: runs in progress hold the daily budget for {\"agent\":\"budget-redispatch-agent\"} ($30.00 reserved, $0.00 spent, of $30.00)";
    private const string SpentHold = "budget: Daily budget reached for {\"agent\":\"budget-redispatch-agent\"}: $30.00 spent of $30.00";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task A_second_task_held_for_the_reservation_of_the_first_is_dispatched_when_the_first_run_ends()
    {
        await SeedAgentAsync();
        await SeedTaskAsync(Prefix + "first", ItemStatus.InProgress, "[]");
        await SeedTaskAsync(Prefix + "second", ItemStatus.Open, System.Text.Json.JsonSerializer.Serialize(new[] { ReservedHold }));

        var completed = await CompleteAsync(Prefix + "first");

        Assert.Equal([Agent], completed.Scheduled.MessagesOf<DispatchAgent>().Select(message => message.AgentId));
    }

    [Fact]
    public async Task A_task_held_because_the_spend_reached_the_budget_is_not_dispatched_again()
    {
        await SeedAgentAsync();
        await SeedTaskAsync(Prefix + "first", ItemStatus.InProgress, "[]");
        await SeedTaskAsync(Prefix + "second", ItemStatus.Open, System.Text.Json.JsonSerializer.Serialize(new[] { SpentHold }));

        var completed = await CompleteAsync(Prefix + "first");

        Assert.Empty(completed.Scheduled.MessagesOf<DispatchAgent>());
    }

    [Fact]
    public async Task A_start_the_runner_refused_for_the_reservation_does_not_dispatch_again_so_a_held_task_cannot_loop()
    {
        await SeedAgentAsync();
        await SeedTaskAsync(Prefix + "first", ItemStatus.Open, System.Text.Json.JsonSerializer.Serialize(new[] { ReservedHold }));

        var refused = await CompleteAsync(Prefix + "first", new CompletedRunRequest(null, RunOutcome.Aborted, "the task was not started (its held reasons say why)"));

        Assert.Empty(refused.Scheduled.MessagesOf<DispatchAgent>());
    }

    private async Task<ITrackedSession> CompleteAsync(string taskId) => await CompleteAsync(taskId, new CompletedRunRequest(null, RunOutcome.Success, null));

    private async Task<ITrackedSession> CompleteAsync(string taskId, CompletedRunRequest request)
    {
        await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).InvokeMessageAndWaitAsync(new AgentRunRequested(taskId, Agent, null, PowerLoomHost.Vault, 60));

        return await host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(Timeout).ExecuteAndWaitAsync(_ => host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/agent-runs/{taskId}/completed");
            scenario.StatusCodeShouldBe(202);
        }));
    }

    private async Task SeedAgentAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{Agent}}}","label":"{{{Agent}}}","enabled":true,"waitFor":[],"handles":[],"model":{"provider":"anthropic","model":"m"}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedTaskAsync(string taskId, ItemStatus status, string heldBy)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem
        {
            Id = taskId,
            Kind = ItemKinds.Research,
            Vault = PowerLoomHost.Vault,
            Title = taskId,
            Status = status,
            Assignee = $"agent:{Agent}",
            HeldBy = heldBy,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync();
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pattern = Prefix + "%";

        await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id LIKE {pattern}");
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
    }
}
