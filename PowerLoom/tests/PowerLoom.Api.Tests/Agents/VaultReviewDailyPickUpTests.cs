using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Tasks;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Tasks.RecoverInterrupted.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// The vault review looks for its tasks once a day (user decision 2026-11-30) and every vault's schedule makes one task a day: that one
// pick-up has to start the task of each vault, and a task an interrupted run left behind has to be there for it. The agent id and task
// ids are this test's own; they are pinned to a test agent so the shipped vault-review agent never sees them.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewDailyPickUpTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "daily-pickup-test-agent";
    private const string Prefix = "daily-pickup-";
    private const string OtherVault = "daily-pickup-vault";
    private const string FirstVaultTask = Prefix + "first";
    private const string SecondVaultTask = Prefix + "second";
    private const string Interrupted = Prefix + "interrupted";
    private const string FiveVaultsBatch = "5";

    public async Task InitializeAsync() => await RemoveSeededRowsAsync();

    public async Task DisposeAsync() => await RemoveSeededRowsAsync();

    [Fact]
    public async Task One_pick_up_with_the_shipped_batch_size_starts_the_task_of_every_vault()
    {
        await SeedAgentAsync(FiveVaultsBatch);
        await SeedTasksAsync([OpenTask(FirstVaultTask, PowerLoomHost.Vault), OpenTask(SecondVaultTask, OtherVault)]);

        await DispatchAsync();

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(FirstVaultTask)).Status);
        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(SecondVaultTask)).Status);
    }

    [Fact]
    public async Task With_the_old_batch_size_of_one_the_second_vault_waits_for_the_next_pick_up()
    {
        await SeedAgentAsync("1");
        await SeedTasksAsync([OpenTask(FirstVaultTask, PowerLoomHost.Vault), OpenTask(SecondVaultTask, OtherVault)]);

        await DispatchAsync();

        var started = (await LoadAsync(FirstVaultTask)).Status == ItemStatus.InProgress ? 1 : 0;
        started += (await LoadAsync(SecondVaultTask)).Status == ItemStatus.InProgress ? 1 : 0;

        Assert.Equal(1, started);
    }

    // The stopped runner never sends the callback that ends the saga, so its row used to hide the task from the next pick-up until it was stale.
    [Fact]
    public async Task A_task_an_interrupted_run_left_is_started_by_the_next_pick_up_even_while_its_saga_row_is_recent()
    {
        await SeedAgentAsync(FiveVaultsBatch);
        await SeedTasksAsync([OpenTask(Interrupted, PowerLoomHost.Vault, ItemStatus.InProgress)]);
        await InsertSagaRowAsync(Interrupted);

        var recovered = await RecoverAsync();

        Assert.Contains(Interrupted, recovered.TaskIds);
        Assert.Equal((ItemStatus.Open, "[]"), ((await LoadAsync(Interrupted)).Status, (await LoadAsync(Interrupted)).HeldBy));

        await DispatchAsync();

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(Interrupted)).Status);
    }

    // The hold an interrupted task showed is a label: the dispatch never reads it, and the claim clears it.
    [Fact]
    public async Task A_task_left_open_with_the_interrupted_hold_and_no_run_is_started_by_the_next_pick_up()
    {
        await SeedAgentAsync(FiveVaultsBatch);
        await SeedTasksAsync([OpenTask(Interrupted, PowerLoomHost.Vault, heldBy: $"[\"{InterruptedRecovery.Reason}\"]")]);

        await DispatchAsync();

        var task = await LoadAsync(Interrupted);

        Assert.Equal((ItemStatus.InProgress, "[]"), (task.Status, task.HeldBy));
    }

    // The recovery removes the saga row, and with it the dispatch the runner's callback would have made: a daily agent would leave the task until its next pick-up.
    [Fact]
    public async Task Recovering_a_task_dispatches_its_agent_without_waiting_for_the_next_pick_up()
    {
        await SeedAgentAsync(FiveVaultsBatch);
        await SeedTasksAsync([OpenTask(Interrupted, PowerLoomHost.Vault, ItemStatus.InProgress)]);
        await InsertSagaRowAsync(Interrupted);

        await RecoverAsync();

        Assert.Equal(ItemStatus.InProgress, await StatusWithinAsync(Interrupted, TimeSpan.FromSeconds(30)));
    }

    [Fact]
    public async Task Recovering_a_task_leaves_the_saga_row_of_a_task_the_runner_runs_now()
    {
        await SeedAgentAsync(FiveVaultsBatch);
        await SeedTasksAsync([OpenTask(Interrupted, PowerLoomHost.Vault, ItemStatus.InProgress)]);
        await InsertSagaRowAsync(Interrupted);

        await RecoverAsync([Interrupted]);

        Assert.True(await HasSagaRowAsync(Interrupted));
    }

    private async Task<RecoveredInterrupted> RecoverAsync(params string[] liveTaskIds)
    {
        var seed = new StatusEndpointSeed(host, 64122);

        return await seed.PostAsync<RecoveredInterrupted>("/api/tasks/recover-interrupted", new { liveTaskIds });
    }

    private Task DispatchAsync()
    {
        return host.Host.TrackActivity().DoNotAssertOnExceptionsDetected().Timeout(TimeSpan.FromSeconds(30)).InvokeMessageAndWaitAsync(new DispatchAgent(Agent));
    }

    private async Task<ItemStatus> StatusWithinAsync(string id, TimeSpan limit)
    {
        var until = DateTime.UtcNow + limit;
        var status = (await LoadAsync(id)).Status;

        while (status == ItemStatus.Open && DateTime.UtcNow < until)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(250));
            status = (await LoadAsync(id)).Status;
        }

        return status;
    }

    private static LocalItem OpenTask(string id, string vault, ItemStatus status = ItemStatus.Open, string heldBy = "[]") => new()
    {
        Id = id,
        Kind = ItemKinds.VaultReview,
        Vault = vault,
        Title = id,
        Status = status,
        Assignee = $"agent:{Agent}",
        HeldBy = heldBy,
    };

    private async Task SeedAgentAsync(string batchSize)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = $$$"""{"id":"{{{Agent}}}","label":"{{{Agent}}}","enabled":true,"waitFor":[],"model":{"provider":"anthropic","model":"m"},"options":{"batchSize":{{{batchSize}}}}}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task SeedTasksAsync(IEnumerable<LocalItem> tasks)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (!await db.Vaults.AnyAsync(vault => vault.Name == OtherVault))
            db.Vaults.Add(new Vault { Name = OtherVault, Features = "{}" });

        db.LocalItems.AddRange(tasks);
        await db.SaveChangesAsync();
    }

    private async Task InsertSagaRowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"INSERT INTO powerloom.agentrunsaga_saga (id, body, last_modified) VALUES ({id}, '{{}}'::jsonb, {DateTime.UtcNow})");
    }

    private async Task<bool> HasSagaRowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRunSagaRows.AnyAsync(row => row.Id == id);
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
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        await db.Vaults.Where(vault => vault.Name == OtherVault).ExecuteDeleteAsync();
    }
}
