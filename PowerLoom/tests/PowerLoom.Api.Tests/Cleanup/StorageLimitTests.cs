using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts;
using PowerLoom.DevHubIntegration.Features.BrowserArtefacts.Models;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;
using PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;
using Wolverine;
using Wolverine.Tracking;
using PowerLoom.MailIntegration.Features.Inbox.Review;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class StorageLimitTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int StoragePbi = 68101;
    private const long Megabyte = 1024 * 1024;
    private const string OrphanRun = "storage-orphan-run";
    private const string Agent = "storage-test";
    private const string CleanupUrl = $"/api/vaults/{PowerLoomHost.Vault}/cleanup";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private static readonly string[] SettingKeys =
    [
        VaultSettings.KeyOf(PowerLoomHost.Vault, CleanupSettingsStore.SettingsKey),
        VaultSettings.KeyOf(PowerLoomHost.Vault, CleanupSettingsStore.ReportKey),
    ];

    private static readonly string[] MeasuredStores =
    [
        ClosedPbiFoldersCleaner.StoreName,
        FailedImportsCleaner.StoreName,
        TrashCleaner.StoreName,
        ReceivedProblemReportsCleaner.StoreName,
        RunEventsCleaner.StoreName,
        FailedRunEventsCleaner.StoreName,
        ToolCallLogCleaner.StoreName,
        OutsideReadsLogCleaner.StoreName,
        FailureReportsCleaner.StoreName,
        RunToolCallsCleaner.StoreName,
        BrowserArtefactsCleaner.StoreName,
        SqlSnapshotsCleaner.StoreName,
        SqlBackupsCleaner.StoreName,
    ];

    private readonly List<string> _files = [];
    private readonly List<string> _folders = [];
    private readonly List<string> _runs = [OrphanRun];
    private readonly List<string> _vaults = [];
    private readonly List<string> _owners = [];
    private List<Config> _settingsBefore = [];

    private FakeBrowserArtefacts Browser => host.Host.Services.GetRequiredService<FakeBrowserArtefacts>();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        _settingsBefore = await Database(scope).Configs.AsNoTracking().Where(row => SettingKeys.Contains(row.Key)).ToListAsync();
    }

    public async Task DisposeAsync()
    {
        _files.ForEach(File.Delete);
        _folders.Where(Directory.Exists).ToList().ForEach(folder => Directory.Delete(folder, recursive: true));
        Browser.Owners.RemoveAll(entry => _owners.Contains(entry.Owner));
        Browser.Deletes.Clear();

        await RemoveSeededRowsAsync();
        await RestoreSettingsAsync();
    }

    [Fact]
    public async Task Usage_lists_every_vault_store_with_what_the_vault_holds()
    {
        var otherVault = await AddVaultAsync(removedAt: null);

        await SaveSettingsAsync(limitMb: 3);

        var before = await UsageAsync();

        SeedFiles();

        var (successRun, failedRun) = await SeedRunsWithEventsAsync();

        AddOwner($"powerloom-run-{successRun}", 5000);
        AddOwner("powerloom-run-999999999", 11);
        AddOwner("someone-else", 13);
        AddOwner(await SeedChatOwnerAsync(PowerLoomHost.Vault), 700);
        AddOwner(await SeedChatOwnerAsync(otherVault), 900);

        var after = await UsageAsync();

        Assert.Equal(MeasuredStores.Order(), after.Areas.Select(area => area.Store).Order());
        Assert.DoesNotContain(after.Areas, area => area.Store == UnattributedRunEventsCleaner.StoreName);
        Assert.All(after.Areas.Where(area => area.Store != SqlBackupsCleaner.StoreName), area => Assert.Null(area.Note));
        Assert.Contains("sandbox service", after.Areas.Single(area => area.Store == SqlBackupsCleaner.StoreName).Note);
        Assert.Equal(500, Growth(before, after, TrashCleaner.StoreName));
        Assert.Equal(150, Growth(before, after, FailedImportsCleaner.StoreName));
        Assert.Equal(700, Growth(before, after, ClosedPbiFoldersCleaner.StoreName));
        Assert.Equal(400, Growth(before, after, SqlSnapshotsCleaner.StoreName));
        Assert.Equal(await RunEventBytesAsync(successRun), Growth(before, after, RunEventsCleaner.StoreName));
        Assert.Equal(await RunEventBytesAsync(failedRun), Growth(before, after, FailedRunEventsCleaner.StoreName));
        Assert.Equal(5700, Growth(before, after, BrowserArtefactsCleaner.StoreName));
        Assert.Equal(3 * Megabyte, after.LimitBytes);
    }

    [Fact]
    public async Task A_row_store_measures_every_row_of_the_vault_however_young()
    {
        var otherVault = await AddVaultAsync(removedAt: null);
        var before = await UsageAsync();

        await SeedToolCallsAsync(PowerLoomHost.Vault, 0, 400);
        await SeedToolCallsAsync(otherVault, 0);

        var after = await UsageAsync();

        Assert.Equal(await ToolCallBytesAsync(PowerLoomHost.Vault), Growth(before, after, RunToolCallsCleaner.StoreName));
    }

    [Fact]
    public async Task A_silent_browser_service_counts_nothing_and_says_why()
    {
        Browser.Reachable = false;

        try
        {
            var usage = await UsageAsync();
            var browser = usage.Areas.Single(area => area.Store == BrowserArtefactsCleaner.StoreName);

            Assert.Equal(0, browser.Bytes);
            Assert.Equal("the browser service didn't answer", browser.Note);
        }
        finally
        {
            Browser.Reachable = true;
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData(7)]
    public async Task A_vault_over_its_limit_is_cleaned_when_no_cleanup_ran_in_the_pause(int? hoursSinceCleanup)
    {
        WriteBigTrashFile();
        await SaveSettingsAsync(limitMb: 1);
        await SetLastCleanupAsync(hoursSinceCleanup);

        var session = await CheckLimitAsync();

        var cleanup = Assert.Single(session.Executed.MessagesOf<CleanUpArtefacts>());
        var report = (await StatusAsync()).LastReport!;

        Assert.Equal(new CleanUpArtefacts(PowerLoomHost.Vault, CleanupTrigger.StorageLimit), cleanup);
        Assert.Equal(CleanupTrigger.StorageLimit, report.Trigger);
        Assert.True(report.DryRun);
    }

    [Theory]
    [InlineData(0, null)]
    [InlineData(100_000, null)]
    [InlineData(1, 5)]
    public async Task No_cleanup_starts_without_a_limit_under_it_or_right_after_a_cleanup(int limitMb, int? hoursSinceCleanup)
    {
        WriteBigTrashFile();
        await SaveSettingsAsync(limitMb);
        await SetLastCleanupAsync(hoursSinceCleanup);

        var session = await CheckLimitAsync();

        Assert.Single(session.Executed.MessagesOf<CheckStorageLimit>());
        Assert.Empty(session.Sent.MessagesOf<CleanUpArtefacts>());
    }

    [Fact]
    public async Task The_hourly_check_is_scheduled_only_for_a_kept_vault_with_a_limit()
    {
        var removed = await AddVaultAsync(removedAt: DateTime.UtcNow);

        await SaveSettingsAsync(limitMb: 5, removed);
        await SaveSettingsAsync(limitMb: 5);

        var limited = await CronEntriesAsync();
        var entry = Assert.Single(limited, candidate => candidate.Key == $"cleanup-limit:{PowerLoomHost.Vault}");

        Assert.Equal(CleanupCronSource.LimitCron, entry.Cron);
        Assert.Equal(new CheckStorageLimit(PowerLoomHost.Vault), entry.Message);
        Assert.DoesNotContain(limited, candidate => candidate.Key == $"cleanup-limit:{removed}");

        await SaveSettingsAsync(limitMb: 0);

        var unlimited = await CronEntriesAsync();

        Assert.DoesNotContain(unlimited, candidate => candidate.Key == $"cleanup-limit:{PowerLoomHost.Vault}");
        Assert.Contains(unlimited, candidate => candidate.Key == $"cleanup:{PowerLoomHost.Vault}");
    }

    [Fact]
    public async Task The_storage_limit_is_saved_and_a_negative_one_is_refused()
    {
        await PutLimitAsync(2048, System.Net.HttpStatusCode.OK);
        await PutLimitAsync(-1, System.Net.HttpStatusCode.BadRequest);

        using var scope = host.Host.Services.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<CleanupSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal(2048, saved.StorageLimitMb);
    }

    [Fact]
    public async Task Run_now_is_reported_as_manual()
    {
        await SaveSettingsAsync(limitMb: 0);

        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(_ => RunNowAsync()));

        var status = await StatusAsync();

        Assert.Equal(CleanupTrigger.Manual, status.LastReport!.Trigger);
    }

    private Task RunNowAsync()
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"{CleanupUrl}/run");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.Accepted);
        });
    }

    private Task PutLimitAsync(int limitMb, System.Net.HttpStatusCode expected)
    {
        return host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveCleanupSettingsRequest(true, 30, 90, 30, 90, 14, 60, 30, 30, 180, limitMb)).ToUrl(CleanupUrl);
            scenario.StatusCodeShouldBe(expected);
        });
    }

    private async Task<CleanupStatus> StatusAsync() => (await host.Host.GetAsJson<CleanupStatus>(CleanupUrl))!;

    private async Task<StorageUsage> UsageAsync() => (await host.Host.GetAsJson<StorageUsage>($"{CleanupUrl}/usage"))!;

    private static long Growth(StorageUsage before, StorageUsage after, string store) => BytesOf(after, store) - BytesOf(before, store);

    private static long BytesOf(StorageUsage usage, string store) => usage.Areas.Single(area => area.Store == store).Bytes;

    private Task<ITrackedSession> CheckLimitAsync()
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(context => context.PublishAsync(new CheckStorageLimit(PowerLoomHost.Vault)));
    }

    private async Task SaveSettingsAsync(int limitMb, string vault = PowerLoomHost.Vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<CleanupSettingsStore>();

        await store.SaveAsync(vault, new CleanupSettings { StorageLimitMb = limitMb }, CancellationToken.None);
    }

    // Null: the vault was never cleaned.
    private async Task SetLastCleanupAsync(int? hoursAgo)
    {
        using var scope = host.Host.Services.CreateScope();

        if (hoursAgo is null)
        {
            await GlobalSettings.DeleteAsync(Database(scope), VaultSettings.KeyOf(PowerLoomHost.Vault, CleanupSettingsStore.ReportKey), CancellationToken.None);

            return;
        }

        var report = new CleanupReport(DateTimeOffset.UtcNow.AddHours(-hoursAgo.Value), true, [], []);

        await scope.ServiceProvider.GetRequiredService<CleanupSettingsStore>().SaveReportAsync(PowerLoomHost.Vault, report, CancellationToken.None);
    }

    private async Task<IReadOnlyList<CronEntry>> CronEntriesAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<CleanupCronSource>().Single();

        return await source.EntriesAsync(CancellationToken.None);
    }

    // 500 bytes of trash, a 150 byte failed import, 700 bytes of backlog and a 400 byte snapshot export.
    private void SeedFiles()
    {
        var backlogFolder = BacklogPath($"pbi/PBI-{StoragePbi}-storage");
        var snapshotFolder = Path.Combine(host.VaultRoot, ".sql-snapshots", "storage");

        _folders.AddRange([backlogFolder, snapshotFolder]);
        WriteFile(Path.Combine(host.VaultRoot, ".trash", "storage", "old.md"), 300);
        WriteFile(BacklogPath(".trash/storage/gone.md"), 200);
        WriteFile(Path.Combine(host.ImportRoot, "failed", "storage.json"), 150);
        WriteFile(Path.Combine(backlogFolder, "notes.md"), 700);
        WriteFile(Path.Combine(snapshotFolder, "20260101T000000Z", "snapshot.json"), 400);
    }

    private void WriteBigTrashFile() => WriteFile(Path.Combine(host.VaultRoot, ".trash", "storage", "big.md"), 2 * Megabyte);

    private string BacklogPath(string relative) => Path.Combine(host.BacklogRoot, PowerLoomHost.Vault, relative);

    private void WriteFile(string path, long bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, new byte[bytes]);
        _files.Add(path);
    }

    private void AddOwner(string owner, long bytes)
    {
        Browser.Owners.Add(new OwnerArtefacts(owner, bytes, DateTimeOffset.UtcNow));
        _owners.Add(owner);
    }

    private async Task<string> AddVaultAsync(DateTime? removedAt)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = Database(scope);
        var name = $"storage-{Guid.NewGuid():N}";

        db.Vaults.Add(new Vault { Name = name, Features = "{}", RemovedAt = removedAt });
        await db.SaveChangesAsync();
        _vaults.Add(name);

        return name;
    }

    private async Task<string> SeedChatOwnerAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();
        var owner = $"powerloom-chat-storage-{Guid.NewGuid():N}";
        var expiresAt = DateTime.UtcNow;

        await Database(scope).Database.ExecuteSqlAsync($"insert into chat_browser_owner (owner, vault, expires_at) values ({owner}, {vault}, {expiresAt})");

        return owner;
    }

    // A successful and a failed run of the vault with trace rows, and one trace row of a run PowerLoom doesn't know.
    private async Task<(string Success, string Failed)> SeedRunsWithEventsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = Database(scope);
        var now = DateTime.UtcNow;
        var success = new AgentRun { PbiId = StoragePbi, Stage = "research", Outcome = RunOutcome.Success, StartedAt = now, EndedAt = now };
        var failed = new AgentRun { PbiId = StoragePbi, Stage = "research", Outcome = RunOutcome.Failed, StartedAt = now, EndedAt = now };

        db.WorkItems.Add(new WorkItem { AdoId = StoragePbi, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "storage", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.Development, SyncedAt = now, AdoChangedAt = now });
        db.AgentRuns.AddRange(success, failed);
        await db.SaveChangesAsync();

        var successId = success.Id.ToString();
        var failedId = failed.Id.ToString();

        _runs.AddRange([successId, failedId]);
        await db.Database.ExecuteSqlAsync($"insert into agent_usage.usage_record (run_id, labels, started_at, ended_at, duration_ms, turns, outcome, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, models) values ({successId}, '{{}}'::jsonb, {now}, {now}, 1, 1, 'success', 1, 1, 0, 0, 0.1, '[]'::jsonb)");
        await db.Database.ExecuteSqlAsync($"insert into agent_usage.run_event (run_id, seq, at, type, payload) values ({successId}, 1, {now}, 'tool', '{{}}'::jsonb), ({successId}, 2, {now}, 'tool', '{{}}'::jsonb), ({failedId}, 1, {now}, 'tool', '{{}}'::jsonb), ({OrphanRun}, 1, {now}, 'tool', '{{}}'::jsonb)");

        return (successId, failedId);
    }

    private async Task SeedToolCallsAsync(string vault, params int[] ageDays)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = Database(scope);

        db.RunToolCalls.AddRange(ageDays.Select(age => new RunToolCall { Vault = vault, AgentId = Agent, RunId = 1, Tool = "test", Ok = true, DurationMs = 1, CalledAt = DateTime.UtcNow.AddDays(-age) }));
        await db.SaveChangesAsync();
    }

    private async Task<long> ToolCallBytesAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();

        return await Database(scope).Database.SqlQuery<long>($"select coalesce(sum(pg_column_size(c.*)), 0)::bigint as \"Value\" from run_tool_call c where c.agent_id = {Agent} and c.vault = {vault}").SingleAsync();
    }

    private async Task<long> RunEventBytesAsync(string runId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await Database(scope).Database.SqlQuery<long>($"select coalesce(sum(pg_column_size(e.*)), 0)::bigint as \"Value\" from agent_usage.run_event e where e.run_id = {runId}").SingleAsync();
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = Database(scope);
        var runs = _runs.ToArray();
        var vaults = _vaults.ToArray();
        var owners = _owners.ToArray();
        var vaultSettings = _vaults.Select(vault => VaultSettings.KeyOf(vault, CleanupSettingsStore.SettingsKey)).ToArray();

        await db.Database.ExecuteSqlAsync($"delete from agent_usage.run_event where run_id = any({runs})");
        await db.Database.ExecuteSqlAsync($"delete from agent_usage.usage_record where run_id = any({runs})");
        await db.Database.ExecuteSqlAsync($"delete from chat_browser_owner where owner = any({owners})");
        await db.RunToolCalls.Where(call => call.AgentId == Agent).ExecuteDeleteAsync();
        await db.AgentRuns.Where(run => run.PbiId == StoragePbi).ExecuteDeleteAsync();
        await db.WorkItems.Where(row => row.AdoId == StoragePbi).ExecuteDeleteAsync();
        await db.Configs.Where(row => vaultSettings.Contains(row.Key)).ExecuteDeleteAsync();
        await db.Vaults.Where(row => vaults.Contains(row.Name)).ExecuteDeleteAsync();
    }

    private async Task RestoreSettingsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = Database(scope);

        await db.Configs.Where(row => SettingKeys.Contains(row.Key)).ExecuteDeleteAsync();
        db.Configs.AddRange(_settingsBefore);
        await db.SaveChangesAsync();
    }

    private static PowerLoomDbContext Database(IServiceScope scope) => scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
}
