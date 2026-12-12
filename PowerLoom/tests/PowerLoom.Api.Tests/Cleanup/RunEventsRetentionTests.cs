using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Cleanup;

// What deletes a run's per-tool trace: a vault's successful runs after their days, its other runs (failed, blocked, aborted,
// never ended) after the longer ones, and the runs no vault owns after Configuration's log retention. Every row kind is
// reached by exactly one cleaner. The vaults and the run ids are this test's own: a real run deletes all that is due.
[Collection(PowerLoomCollection.Name)]
public sealed class RunEventsRetentionTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Vault = "run-events-test-vault";
    private const string RemovedVault = "run-events-removed-vault";
    private const string Prefix = "run-events-test-";
    private const string OrphanRun = "run-events-test-orphan";

    private string? foundOperations;
    private long successRun;
    private long recentFailedRun;
    private long oldFailedRun;
    private long unfinishedRun;
    private long jobRun;
    private long removedVaultRun;

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foundOperations = await GlobalSettings.ReadRawAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);

        await RemoveSeededRowsAsync();
        await AddVaultsAsync(db);
    }

    public async Task DisposeAsync()
    {
        await RemoveSeededRowsAsync();
    }

    [Fact]
    public async Task A_preview_reports_what_each_cleaner_would_take_and_deletes_nothing()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("2 rows", results[RunEventsCleaner.StoreName].Note);
        Assert.Equal("4 rows", results[FailedRunEventsCleaner.StoreName].Note);
        Assert.Equal("4 rows", results[UnattributedRunEventsCleaner.StoreName].Note);
        Assert.All(results.Values, result => Assert.All(result.Actions, action => Assert.False(action.Deleted)));
        Assert.Equal(AllEventRows, await AllEventRowsAsync());
    }

    [Fact]
    public async Task The_vault_dry_run_setting_does_not_keep_the_rows()
    {
        await SeedAsync();

        await CleanAsync(dryRun: true);

        Assert.Equal(0, await EventRowsAsync([successRun]));
        Assert.Equal(0, await EventRowsAsync([oldFailedRun]));
        Assert.Equal(1, await EventRowsAsync(OrphanRun));
    }

    [Fact]
    public async Task A_preview_deletes_nothing_even_when_the_settings_say_to_delete()
    {
        await SeedAsync();

        await CleanAsync(dryRun: false, preview: true);

        Assert.Equal(AllEventRows, await AllEventRowsAsync());
    }

    [Fact]
    public async Task A_real_run_leaves_only_what_is_inside_its_buffer()
    {
        await SeedAsync();

        await CleanAsync(dryRun: false);

        Assert.Equal(0, await EventRowsAsync([successRun]));
        Assert.Equal(2, await EventRowsAsync([recentFailedRun]));
        Assert.Equal(0, await EventRowsAsync([oldFailedRun]));
        Assert.Equal(0, await EventRowsAsync([unfinishedRun]));
        Assert.Equal(1, await EventRowsAsync([jobRun]));
        Assert.Equal(0, await EventRowsAsync([removedVaultRun]));
        Assert.Equal(1, await EventRowsAsync(OrphanRun));
    }

    [Fact]
    public async Task A_failed_run_keeps_its_events_past_the_days_of_a_successful_one()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: false);

        Assert.Equal("2 rows", results[RunEventsCleaner.StoreName].Note);
        Assert.Equal(2, await EventRowsAsync([recentFailedRun]));
    }

    [Fact]
    public async Task The_failed_run_days_set_to_zero_keep_those_events_for_good()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: false, settings: new CleanupSettings { DryRun = false, FailedRunEventDays = 0 });

        Assert.Equal("off (0 days)", results[FailedRunEventsCleaner.StoreName].Note);
        Assert.Equal(2, await EventRowsAsync([oldFailedRun]));
        Assert.Equal(2, await EventRowsAsync([unfinishedRun]));
    }

    [Fact]
    public async Task The_days_saved_for_runs_no_vault_owns_replace_the_default()
    {
        await SeedAsync();
        await SaveUnattributedDaysAsync(5);

        var results = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("6 rows", results[UnattributedRunEventsCleaner.StoreName].Note);
    }

    // Events seeded: the successful run 2, the recent failed run 2, the old failed run 2, the unfinished run 2, the job run
    // 2 (one old, one recent), the removed vault's run 2, the orphans 2 (one old, one recent).
    private const int AllEventRows = 14;

    private Task<int> AllEventRowsAsync() => EventRowsAsync([successRun, recentFailedRun, oldFailedRun, unfinishedRun, jobRun, removedVaultRun], OrphanRun);

    private async Task<Dictionary<string, CleanerResult>> CleanAsync(bool dryRun, bool preview = false, CleanupSettings? settings = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var context = new CleanupContext(Vault, settings ?? new CleanupSettings { DryRun = dryRun }, DateTimeOffset.UtcNow, preview);
        var results = new Dictionary<string, CleanerResult>();
        var cleaners = scope.ServiceProvider.GetServices<IArtefactCleaner>().Where(cleaner => cleaner is RunEventsCleaner or FailedRunEventsCleaner or UnattributedRunEventsCleaner);

        foreach (var cleaner in cleaners)
            results[cleaner.Store] = await cleaner.CleanAsync(context, CancellationToken.None);

        return results;
    }

    // The successful run ended 100 days ago (past the 90, inside the 180); a failed one 100 days ago (kept) and one 200 days
    // ago (gone); a run that never recorded its end, events 200 days old; a vault job (no PBI, no task) with an event 100 days
    // old and one 10 days old; a run of a removed vault, 100 days old; two events of a run that has no row, 100 and 10 days old.
    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        successRun = await AddRunAsync(db, Vault, "success", 100);
        recentFailedRun = await AddRunAsync(db, Vault, "failed", 100);
        oldFailedRun = await AddRunAsync(db, Vault, "blocked", 200);
        unfinishedRun = await AddRunAsync(db, Vault, null, 200);
        jobRun = await AddRunAsync(db, null, "success", 100, eventAges: [100, 10]);
        removedVaultRun = await AddRunAsync(db, RemovedVault, "success", 100);

        await AddEventsAsync(db, OrphanRun, [100, 10]);
    }

    private static async Task<long> AddRunAsync(PowerLoomDbContext db, string? vault, string? outcome, int endedDaysAgo, int[]? eventAges = null)
    {
        var itemId = vault is null ? null : $"{Prefix}{Guid.NewGuid():N}";

        if (itemId is not null)
        {
            db.LocalItems.Add(new LocalItem { Id = itemId, Kind = ItemKinds.Research, Vault = vault!, Title = itemId, Status = ItemStatus.Done, Assignee = "agent:run-events-test", HeldBy = "[]", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }

        var endedAt = DateTime.UtcNow.AddDays(-endedDaysAgo);
        var run = new AgentRun { ItemId = itemId, Stage = "research", Outcome = RunOutcome.Success, StartedAt = endedAt.AddMinutes(-5), EndedAt = endedAt };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        if (outcome is not null)
            await AddUsageRecordAsync(db, run.Id, outcome, endedAt);

        await AddEventsAsync(db, run.Id.ToString(), eventAges ?? [endedDaysAgo, endedDaysAgo]);

        return run.Id;
    }

    private static Task<int> AddUsageRecordAsync(PowerLoomDbContext db, long runId, string outcome, DateTime endedAt)
    {
        var id = runId.ToString();

        return db.Database.ExecuteSqlAsync($"insert into agent_usage.usage_record (run_id, labels, started_at, ended_at, duration_ms, turns, outcome, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, models) values ({id}, '{{}}'::jsonb, {endedAt}, {endedAt}, 1, 1, {outcome}, 1, 1, 0, 0, 0.1, '[]'::jsonb)");
    }

    private static async Task AddEventsAsync(PowerLoomDbContext db, string runId, int[] ageDays)
    {
        for (var seq = 0; seq < ageDays.Length; seq++)
        {
            var at = DateTime.UtcNow.AddDays(-ageDays[seq]);

            await db.Database.ExecuteSqlAsync($"insert into agent_usage.run_event (run_id, seq, at, type, payload) values ({runId}, {seq + 1}, {at}, 'tool', '{{}}'::jsonb)");
        }
    }

    private static async Task AddVaultsAsync(PowerLoomDbContext db)
    {
        db.Vaults.Add(new Vault { Name = Vault, Features = "{}" });
        db.Vaults.Add(new Vault { Name = RemovedVault, Features = "{}", RemovedAt = DateTime.UtcNow.AddDays(-10) });
        await db.SaveChangesAsync();
    }

    private async Task SaveUnattributedDaysAsync(int days)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), LogRetentionStore.SettingsKey, new { unattributedRunEventDays = days }, CancellationToken.None);
    }

    private Task<int> EventRowsAsync(long[] runIds) => EventRowsAsync(runIds, null);

    private Task<int> EventRowsAsync(string orphanRun) => EventRowsAsync([], orphanRun);

    private async Task<int> EventRowsAsync(long[] runIds, string? orphanRun)
    {
        using var scope = host.Host.Services.CreateScope();
        var ids = runIds.Select(id => id.ToString()).Concat(orphanRun is null ? [] : [orphanRun]).ToArray();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.SqlQuery<int>($"select count(*)::int as \"Value\" from agent_usage.run_event where run_id = any({ids})").SingleAsync();
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var runIds = await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).Join(db.AgentRuns, item => item.Id, run => run.ItemId, (_, run) => run.Id).ToListAsync();
        var jobRuns = jobRun == 0 ? [] : new List<long> { jobRun };
        var ids = runIds.Concat(jobRuns).Select(id => id.ToString()).Append(OrphanRun).ToArray();

        await db.Database.ExecuteSqlAsync($"delete from agent_usage.run_event where run_id = any({ids})");
        await db.Database.ExecuteSqlAsync($"delete from agent_usage.usage_record where run_id = any({ids})");
        await db.AgentRuns.Where(run => runIds.Contains(run.Id) || jobRuns.Contains(run.Id)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Id.StartsWith(Prefix)).ExecuteDeleteAsync();
        await db.Vaults.Where(vault => vault.Name == Vault || vault.Name == RemovedVault).ExecuteDeleteAsync();
        await GlobalSettings.DeleteAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);

        if (foundOperations is not null)
            db.Configs.Add(new Config { Key = LogRetentionStore.SettingsKey, Value = foundOperations, UpdatedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }
}
