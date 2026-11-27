using Microsoft.Extensions.Options;
using PowerLoom.Api.Tests.Vaults;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.SqlIntegration.Features.LocalSql.Cleaners;

namespace PowerLoom.Api.Tests.Cleanup;

public sealed class SqlSnapshotsCleanerTests : IDisposable
{
    private const string Vault = "docs";
    private static readonly DateTimeOffset Now = new(2026, 11, 8, 12, 0, 0, TimeSpan.Zero);

    private readonly string vaults = Path.Combine(Path.GetTempPath(), "powerloom-tests", Guid.NewGuid().ToString("N"));

    [Fact]
    public async Task Exports_past_the_buffer_go_and_newer_ones_stay()
    {
        var old = Export("shop", Now.AddDays(-40));
        var older = Export("shop", Now.AddDays(-80));
        var recent = Export("shop", Now.AddDays(-10));

        var result = await CleanAsync();

        Assert.False(Directory.Exists(old));
        Assert.False(Directory.Exists(older));
        Assert.True(Directory.Exists(recent));
        Assert.Equal(2, result.Actions.Count);
        Assert.All(result.Actions, action => Assert.True(action.Deleted));
    }

    [Fact]
    public async Task The_newest_export_of_a_name_stays_however_old_it_is()
    {
        var only = Export("shop", Now.AddDays(-200));
        var newest = Export("orders", Now.AddDays(-100));
        var older = Export("orders", Now.AddDays(-150));

        var result = await CleanAsync();

        Assert.True(Directory.Exists(only));
        Assert.True(Directory.Exists(newest));
        Assert.False(Directory.Exists(older));
        Assert.Single(result.Actions);
    }

    [Fact]
    public async Task The_export_latest_json_names_stays_even_when_it_is_not_the_newest()
    {
        var newest = Export("shop", Now.AddDays(-50));
        var pointed = Export("shop", Now.AddDays(-60));
        var other = Export("shop", Now.AddDays(-70));

        WritePointer("shop", pointed);

        await CleanAsync();

        Assert.True(Directory.Exists(newest));
        Assert.True(Directory.Exists(pointed));
        Assert.False(Directory.Exists(other));
    }

    [Theory]
    [InlineData("{not json")]
    [InlineData("null")]
    [InlineData("{\"folder\":42}")]
    [InlineData("{\"createdAt\":\"2026-09-01T00:00:00Z\"}")]
    [InlineData("")]
    public async Task A_latest_json_that_names_nothing_still_keeps_the_newest_export(string pointer)
    {
        var newest = Export("shop", Now.AddDays(-50));
        var other = Export("shop", Now.AddDays(-70));

        File.WriteAllText(Path.Combine(NameFolder("shop"), "latest.json"), pointer);

        await CleanAsync();

        Assert.True(Directory.Exists(newest));
        Assert.False(Directory.Exists(other));
        Assert.True(File.Exists(Path.Combine(NameFolder("shop"), "latest.json")));
    }

    [Fact]
    public async Task Every_name_is_judged_on_its_own()
    {
        var shopNewest = Export("shop", Now.AddDays(-5));
        var shopOld = Export("shop", Now.AddDays(-60));
        var ordersNewest = Export("orders", Now.AddDays(-45));
        var ordersOld = Export("orders", Now.AddDays(-90));

        await CleanAsync();

        Assert.True(Directory.Exists(shopNewest));
        Assert.False(Directory.Exists(shopOld));
        Assert.True(Directory.Exists(ordersNewest));
        Assert.False(Directory.Exists(ordersOld));
    }

    [Fact]
    public async Task Anything_that_is_not_a_stamped_export_folder_is_left_alone()
    {
        Export("shop", Now.AddDays(-5));

        var folders = new[] { "backup", "2026-01-01", "20260101T000000", "20260101", "20261301T000000Z", "latest", "20260101T000000Z.old" };
        var paths = folders.Select(folder => MakeFolder(Path.Combine(NameFolder("shop"), folder))).ToList();
        var stray = Path.Combine(NameFolder("shop"), "20250101T000000Z.sql");
        var looseFile = Path.Combine(vaults, Vault, ".sql-snapshots", "readme.md");

        File.WriteAllText(stray, "x");
        File.WriteAllText(looseFile, "x");

        var result = await CleanAsync();

        Assert.Empty(result.Actions);
        Assert.All(paths, path => Assert.True(Directory.Exists(path), path));
        Assert.True(File.Exists(stray));
        Assert.True(File.Exists(looseFile));
    }

    [Fact]
    public async Task The_age_is_the_stamp_in_the_name_not_the_last_write_of_the_folder()
    {
        Export("shop", Now.AddDays(-1));

        var stampedOld = Export("shop", Now.AddDays(-60));
        var stampedRecent = Export("shop", Now.AddDays(-3));

        Directory.SetLastWriteTimeUtc(stampedOld, Now.UtcDateTime);
        Directory.SetLastWriteTimeUtc(stampedRecent, Now.UtcDateTime.AddDays(-300));

        await CleanAsync();

        Assert.False(Directory.Exists(stampedOld));
        Assert.True(Directory.Exists(stampedRecent));
    }

    [Fact]
    public async Task An_export_is_deleted_with_everything_in_it_and_not_moved_to_a_trash()
    {
        Export("shop", Now.AddDays(-1));

        var old = Export("shop", Now.AddDays(-60), "02-data/001-dbo.orders.sql");

        await CleanAsync();

        Assert.False(Directory.Exists(old));
        Assert.False(Directory.Exists(Path.Combine(vaults, Vault, ".trash")));
        Assert.DoesNotContain(Directory.GetFiles(vaults, "*", SearchOption.AllDirectories), file => file.EndsWith("001-dbo.orders.sql", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_dry_run_reports_the_exports_with_their_size_and_date_and_deletes_nothing()
    {
        Export("shop", Now.AddDays(-1));

        var old = Export("shop", Now.AddDays(-60));
        var context = ContextOf(new CleanupSettings { DryRun = true, SqlSnapshotDays = 30 });

        var result = await new SqlSnapshotsCleaner(Roots()).CleanAsync(context, CancellationToken.None);
        var action = Assert.Single(result.Actions);

        Assert.True(Directory.Exists(old));
        Assert.False(action.Deleted);
        Assert.Equal($".sql-snapshots/shop/{Path.GetFileName(old)}", action.Target);
        Assert.True(action.Bytes > 0);
        Assert.Equal(Now.AddDays(-60), action.Since);
    }

    [Fact]
    public async Task A_preview_deletes_nothing_even_when_the_settings_delete()
    {
        Export("shop", Now.AddDays(-1));

        var old = Export("shop", Now.AddDays(-60));
        var context = ContextOf(new CleanupSettings { DryRun = false, SqlSnapshotDays = 30 }, preview: true);

        var result = await new SqlSnapshotsCleaner(Roots()).CleanAsync(context, CancellationToken.None);

        Assert.True(Directory.Exists(old));
        Assert.Single(result.Actions);
        Assert.All(result.Actions, action => Assert.False(action.Deleted));
    }

    [Fact]
    public async Task Zero_days_switches_the_store_off()
    {
        Export("shop", Now.AddDays(-1));

        var old = Export("shop", Now.AddDays(-400));
        var result = await new SqlSnapshotsCleaner(Roots()).CleanAsync(ContextOf(new CleanupSettings { DryRun = false, SqlSnapshotDays = 0 }), CancellationToken.None);

        Assert.True(Directory.Exists(old));
        Assert.Empty(result.Actions);
        Assert.Equal("off (0 days)", result.Note);
    }

    [Fact]
    public async Task A_vault_without_exports_has_nothing_to_clean()
    {
        Directory.CreateDirectory(Path.Combine(vaults, Vault));

        var result = await CleanAsync();

        Assert.Empty(result.Actions);
        Assert.Null(result.Note);
    }

    [Fact]
    public async Task A_snapshot_folder_that_links_out_of_the_vault_is_reported_and_nothing_behind_it_goes()
    {
        var outside = Path.Combine(vaults, "outside");
        var exports = new[] { -60, -80 }.Select(days => MakeFolder(Path.Combine(outside, "shop", Now.AddDays(days).UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'")))).ToList();

        LinkFixture.LinkFolder(Path.Combine(vaults, Vault, ".sql-snapshots"), outside);

        var result = await CleanAsync();

        var action = Assert.Single(result.Actions);

        Assert.Equal(".sql-snapshots", action.Target);
        Assert.NotNull(action.Error);
        Assert.False(action.Deleted);
        Assert.All(exports, folder => Assert.True(File.Exists(Path.Combine(folder, "keep.txt")), folder));
    }

    [Fact]
    public async Task Another_vaults_exports_are_not_touched()
    {
        Export("shop", Now.AddDays(-1));
        Export("shop", Now.AddDays(-1), vault: "other");

        var mine = Export("shop", Now.AddDays(-60));
        var theirs = Export("shop", Now.AddDays(-60), vault: "other");

        await CleanAsync();

        Assert.False(Directory.Exists(mine));
        Assert.True(Directory.Exists(theirs));
    }

    [Fact]
    public async Task The_storage_is_every_file_of_the_vaults_snapshot_folder_however_old()
    {
        Export("shop", Now.AddDays(-1));

        var old = Export("shop", Now.AddDays(-60), "02-data/001-dbo.orders.sql");

        WritePointer("shop", old);
        Export("shop", Now.AddDays(-60), vault: "other");

        var pointerBytes = new FileInfo(Path.Combine(NameFolder("shop"), "latest.json")).Length;

        var size = await MeasureAsync();

        Assert.Equal(new AreaSize(2 + 2 + pointerBytes), size);
        Assert.True(Directory.Exists(old));
    }

    [Fact]
    public async Task A_vault_without_exports_takes_no_storage()
    {
        Directory.CreateDirectory(Path.Combine(vaults, Vault));

        var size = await MeasureAsync();

        Assert.Equal(new AreaSize(0), size);
    }

    [Fact]
    public async Task A_snapshot_folder_that_links_out_of_the_vault_is_not_measured_and_says_why()
    {
        var outside = Path.Combine(vaults, "outside");

        MakeFolder(Path.Combine(outside, "shop"));
        LinkFixture.LinkFolder(Path.Combine(vaults, Vault, ".sql-snapshots"), outside);

        var size = await MeasureAsync();

        Assert.Equal(0, size.Bytes);
        Assert.StartsWith(".sql-snapshots: ", size.Note);
    }

    public void Dispose()
    {
        if (Directory.Exists(vaults))
        {
            FolderTree.Delete(vaults);
        }
    }

    private Task<CleanerResult> CleanAsync() =>
        new SqlSnapshotsCleaner(Roots()).CleanAsync(ContextOf(new CleanupSettings { DryRun = false, SqlSnapshotDays = 30 }), CancellationToken.None);

    private Task<AreaSize> MeasureAsync() => new SqlSnapshotsCleaner(Roots()).MeasureAsync(Vault, CancellationToken.None);

    private VaultRoots Roots() =>new(Options.Create(new VaultOptions { Root = vaults }));

    private static CleanupContext ContextOf(CleanupSettings settings, bool preview = false) => new(Vault, settings, Now, preview);

    private string NameFolder(string name, string vault = Vault) => Path.Combine(vaults, vault, ".sql-snapshots", name);

    private string Export(string name, DateTimeOffset stamp, string file = "snapshot.json", string vault = Vault)
    {
        var folder = Path.Combine(NameFolder(name, vault), stamp.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'"));
        var path = Path.Combine(folder, file);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, "{}");

        return folder;
    }

    private void WritePointer(string name, string folder)
    {
        var pointer = $"{{\"folder\":\".sql-snapshots/{name}/{Path.GetFileName(folder)}\",\"createdAt\":\"2026-09-01T00:00:00Z\"}}";

        File.WriteAllText(Path.Combine(NameFolder(name), "latest.json"), pointer);
    }

    private static string MakeFolder(string path)
    {
        Directory.CreateDirectory(path);
        File.WriteAllText(Path.Combine(path, "keep.txt"), "x");
        Directory.SetLastWriteTimeUtc(path, Now.UtcDateTime.AddDays(-400));

        return path;
    }
}
