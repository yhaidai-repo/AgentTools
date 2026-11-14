using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class SqlCleanupJobTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private const string TrashFolderName = "sql-cleanup";
    private static readonly DateTime LongAgo = DateTime.UtcNow.AddDays(-100);

    private string SnapshotsRoot => Path.Combine(host.VaultRoot, ".sql-snapshots");

    [Fact]
    public async Task A_preview_lists_what_a_real_run_would_take_and_deletes_nothing_whatever_the_settings_say()
    {
        var old = Export("shop", DateTimeOffset.UtcNow.AddDays(-60));

        Export("shop", DateTimeOffset.UtcNow.AddDays(-2));

        var trashed = TrashFile($"{TrashFolderName}/old.md", LongAgo);

        await SaveSettingsAsync(dryRun: false);

        var before = await StatusAsync();
        var rowsBefore = (await LogRowsAsync()).Count;
        var report = await PreviewAsync();
        var stores = report.Stores.ToDictionary(store => store.Store);
        var snapshots = stores[SqlSnapshotsCleaner.StoreName];
        var target = Assert.Single(snapshots.Targets!);

        Assert.True(report.DryRun);
        Assert.Equal(1, snapshots.Items);
        Assert.Equal($".sql-snapshots/shop/{Path.GetFileName(old)}", target.Target);
        Assert.True(target.Bytes > 0);
        Assert.Equal(60, target.AgeDays);
        Assert.Equal(0, snapshots.MoreTargets);
        Assert.Contains("sandbox service", stores[SqlBackupsCleaner.StoreName].Note);
        Assert.Contains(stores[TrashCleaner.StoreName].Targets!, trash => trash.Target.EndsWith($"{TrashFolderName}/old.md", StringComparison.Ordinal) && trash.AgeDays >= 100);
        Assert.True(Directory.Exists(old));
        Assert.True(File.Exists(trashed));
        Assert.Equal(rowsBefore, (await LogRowsAsync()).Count);
        Assert.Equal(before?.LastReport?.RanAt, (await StatusAsync())?.LastReport?.RanAt);
    }

    [Fact]
    public async Task A_preview_keeps_at_most_200_targets_per_store_and_counts_the_rest()
    {
        var newest = DateTimeOffset.UtcNow.AddDays(-1);

        Export("bulk", newest);

        for (var index = 0; index < 205; index++)
            Export("bulk", newest.AddDays(-40).AddSeconds(-index));

        await SaveSettingsAsync(dryRun: false);

        var snapshots = (await PreviewAsync()).Stores.Single(store => store.Store == SqlSnapshotsCleaner.StoreName);

        Assert.Equal(205, snapshots.Items);
        Assert.Equal(200, snapshots.Targets!.Count);
        Assert.Equal(5, snapshots.MoreTargets);
    }

    [Fact]
    public async Task A_dry_run_reports_the_old_exports_and_a_real_run_deletes_them_keeping_the_newest()
    {
        var old = Export("shop", DateTimeOffset.UtcNow.AddDays(-60));
        var recent = Export("shop", DateTimeOffset.UtcNow.AddDays(-3));
        var only = Export("orders", DateTimeOffset.UtcNow.AddDays(-200));

        await SaveSettingsAsync(dryRun: true);
        await RunAsync();

        var dryRun = (await StatusAsync())!.LastReport!.Stores.Single(store => store.Store == SqlSnapshotsCleaner.StoreName);

        Assert.Equal(1, dryRun.Items);
        Assert.True(Directory.Exists(old));
        Assert.Contains(await LogRowsAsync(), row => row.Resource == SqlSnapshotsCleaner.StoreName && row.Outcome == CleanupLog.Planned && row.Request == "dry-run");

        await SaveSettingsAsync(dryRun: false);
        await RunAsync();

        var real = (await StatusAsync())!.LastReport!.Stores.Single(store => store.Store == SqlSnapshotsCleaner.StoreName);

        Assert.Equal(1, real.Items);
        Assert.False(Directory.Exists(old));
        Assert.True(Directory.Exists(recent));
        Assert.True(Directory.Exists(only));
        Assert.Contains(await LogRowsAsync(), row => row.Resource == SqlSnapshotsCleaner.StoreName && row.Outcome == CleanupLog.Ok && row.Request == "delete");
    }

    [Fact]
    public async Task The_sql_buffers_are_saved_default_to_30_days_and_refuse_negative_days()
    {
        var defaults = new CleanupSettings();

        Assert.Equal(30, defaults.SqlSnapshotDays);
        Assert.Equal(30, defaults.SqlAutoBackupDays);

        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveCleanupSettingsRequest(true, 30, 90, 30, 90, 14, 60, 12, 0, 180)).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/cleanup");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.OK);
        });

        using var scope = host.Host.Services.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<CleanupSettingsStore>().ReadAsync(PowerLoomHost.Vault, CancellationToken.None);

        Assert.Equal(12, saved.SqlSnapshotDays);
        Assert.Equal(0, saved.SqlAutoBackupDays);

        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveCleanupSettingsRequest(true, 30, 90, 30, 90, 14, 60, -1, 30, 180)).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/cleanup");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveCleanupSettingsRequest(true, 30, 90, 30, 90, 14, 60, 30, -1, 180)).ToUrl($"/api/vaults/{PowerLoomHost.Vault}/cleanup");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });
    }

    public Task InitializeAsync() => Task.CompletedTask;

    // The vault is shared with the other cleanup tests: leave no export, trash file or switched-on deletion behind.
    public async Task DisposeAsync()
    {
        host.Host.Services.GetRequiredService<FakeBrowserArtefacts>().Deletes.Clear();
        DeleteFolder(SnapshotsRoot);
        DeleteFolder(Path.Combine(host.VaultRoot, ".trash", TrashFolderName));
        await SaveSettingsAsync(new CleanupSettings());
    }

    private async Task<CleanupReport> PreviewAsync()
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"/api/vaults/{PowerLoomHost.Vault}/cleanup/preview");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.OK);
        });

        return result.ReadAsJson<CleanupReport>()!;
    }

    private Task<CleanupStatus?> StatusAsync() => host.Host.GetAsJson<CleanupStatus>($"/api/vaults/{PowerLoomHost.Vault}/cleanup");

    private async Task RunAsync()
    {
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(context => context.PublishAsync(new CleanUpArtefacts(PowerLoomHost.Vault)));
    }

    private Task SaveSettingsAsync(bool dryRun) => SaveSettingsAsync(new CleanupSettings { DryRun = dryRun, SqlSnapshotDays = 30 });

    private async Task SaveSettingsAsync(CleanupSettings settings)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<CleanupSettingsStore>().SaveAsync(PowerLoomHost.Vault, settings, CancellationToken.None);
    }

    private static void DeleteFolder(string folder)
    {
        if (Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }

    private string Export(string name, DateTimeOffset stamp)
    {
        var folder = Path.Combine(SnapshotsRoot, name, stamp.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'"));

        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "snapshot.json"), "{}");

        return folder;
    }

    private string TrashFile(string relative, DateTime modifiedAt)
    {
        var path = Path.Combine(host.VaultRoot, ".trash", relative);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, "gone");
        File.SetLastWriteTimeUtc(path, modifiedAt);

        return path;
    }

    private async Task<List<DataAccess>> LogRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().DataAccesses.AsNoTracking().Where(row => row.Kind == CleanupLog.Kind && row.Vault == PowerLoomHost.Vault).ToListAsync();
    }
}
