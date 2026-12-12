using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class LogRetentionCleanersTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "retention-test";

    // Its own vault: a real run deletes every old row of the vault it runs for, and no other test's rows may be among them.
    private const string Vault = "retention-test-vault";

    private string? foundOperations;

    // Tool calls 100 and 400 days old go with the 90 days default and 10 days old stays; an outside read 100 days old
    // stays within the 365 days and 400 days old goes; a failure report follows the outside reads; a tool call record follows the tool calls.
    private static readonly int[] ToolCallAges = [100, 10, 400];
    private static readonly int[] OutsideReadAges = [100, 400];
    private static readonly int[] FailureReportAges = [400, 10];
    private static readonly int[] RunToolCallAges = [100, 10, 400];

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        foundOperations = await GlobalSettings.ReadRawAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);

        if (!await db.Vaults.AnyAsync(vault => vault.Name == Vault))
        {
            db.Vaults.Add(new Vault { Name = Vault, Features = "{}" });
            await db.SaveChangesAsync();
        }

        await RemoveSeededRowsAsync();
    }

    public async Task DisposeAsync()
    {
        await RemoveSeededRowsAsync();

        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Vaults.Where(vault => vault.Name == Vault).ExecuteDeleteAsync();
    }

    [Fact]
    public async Task A_preview_reports_the_rows_past_the_default_retention_and_deletes_nothing()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("2 rows", results[ToolCallLogCleaner.StoreName].Note);
        Assert.Equal("1 rows", results[OutsideReadsLogCleaner.StoreName].Note);
        Assert.Equal("1 rows", results[FailureReportsCleaner.StoreName].Note);
        Assert.Equal("2 rows", results[RunToolCallsCleaner.StoreName].Note);
        Assert.All(results.Values, result => Assert.All(result.Actions, action => Assert.False(action.Deleted)));
        Assert.Equal(5, await DataAccessRowsAsync());
        Assert.Equal(2, await FailureReportRowsAsync());
        Assert.Equal(3, await RunToolCallRowsAsync());
    }

    [Fact]
    public async Task A_real_run_deletes_the_rows_past_the_default_retention_and_keeps_the_rest()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: false);

        Assert.All(results.Values, result => Assert.All(result.Actions, action => Assert.True(action.Deleted)));
        Assert.Equal([10, 100], await DataAccessAgesAsync());
        Assert.Equal(1, await FailureReportRowsAsync());
        Assert.Equal(1, await RunToolCallRowsAsync());
    }

    [Fact]
    public async Task The_vault_dry_run_setting_does_not_keep_the_rows()
    {
        await SeedAsync();

        var results = await CleanAsync(dryRun: true);

        Assert.All(results.Values, result => Assert.All(result.Actions, action => Assert.True(action.Deleted)));
        Assert.Equal([10, 100], await DataAccessAgesAsync());
    }

    [Fact]
    public async Task A_preview_deletes_nothing_even_when_the_settings_say_to_delete()
    {
        await SeedAsync();

        await CleanAsync(dryRun: false, preview: true);

        Assert.Equal(5, await DataAccessRowsAsync());
        Assert.Equal(2, await FailureReportRowsAsync());
        Assert.Equal(3, await RunToolCallRowsAsync());
    }

    [Fact]
    public async Task The_retention_days_saved_in_configuration_replace_the_defaults()
    {
        await SeedAsync();
        await SaveRetentionAsync(toolCallDays: 5, dataAccessDays: 20);

        var results = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("3 rows", results[ToolCallLogCleaner.StoreName].Note);
        Assert.Equal("2 rows", results[OutsideReadsLogCleaner.StoreName].Note);
        Assert.Equal("1 rows", results[FailureReportsCleaner.StoreName].Note);
    }

    [Fact]
    public async Task Tool_calls_never_outlive_the_outside_reads()
    {
        await SeedAsync();
        await SaveRetentionAsync(toolCallDays: 200, dataAccessDays: 50);

        var results = await CleanAsync(dryRun: false, preview: true);

        Assert.Equal("2 rows", results[ToolCallLogCleaner.StoreName].Note);
        Assert.Equal("2 rows", results[OutsideReadsLogCleaner.StoreName].Note);
        Assert.Equal("2 rows", results[RunToolCallsCleaner.StoreName].Note);
    }

    private async Task<Dictionary<string, CleanerResult>> CleanAsync(bool dryRun, bool preview = false)
    {
        using var scope = host.Host.Services.CreateScope();
        var context = new CleanupContext(Vault, new CleanupSettings { DryRun = dryRun }, DateTimeOffset.UtcNow, preview);
        var results = new Dictionary<string, CleanerResult>();

        foreach (var cleaner in scope.ServiceProvider.GetServices<IArtefactCleaner>().Where(cleaner => cleaner is ToolCallLogCleaner or OutsideReadsLogCleaner or FailureReportsCleaner or RunToolCallsCleaner))
            results[cleaner.Store] = await cleaner.CleanAsync(context, CancellationToken.None);

        return results;
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.DataAccesses.AddRange(ToolCallAges.Select(age => AccessOf("repo", age)));
        db.DataAccesses.AddRange(OutsideReadAges.Select(age => AccessOf("sql", age)));
        await db.SaveChangesAsync();

        foreach (var age in FailureReportAges)
            await InsertFailureReportAsync(db, age);

        db.RunToolCalls.AddRange(RunToolCallAges.Select(RunToolCallOf));
        await db.SaveChangesAsync();
    }

    private static RunToolCall RunToolCallOf(int ageDays) => new()
    {
        Vault = Vault,
        AgentId = Agent,
        RunId = 1,
        Tool = "test",
        Ok = true,
        DurationMs = 1,
        CalledAt = DateTime.UtcNow.AddDays(-ageDays),
    };

    private static DataAccess AccessOf(string kind, int ageDays) => new()
    {
        Vault = Vault,
        AgentId = Agent,
        Tool = "test",
        Kind = kind,
        Resource = "test",
        Target = "test",
        Request = "test",
        Outcome = "ok",
        StartedAt = DateTime.UtcNow.AddDays(-ageDays),
        DurationMs = 1,
    };

    private static Task<int> InsertFailureReportAsync(PowerLoomDbContext db, int ageDays)
    {
        var createdAt = DateTime.UtcNow.AddDays(-ageDays);

        return db.Database.ExecuteSqlAsync($"insert into run_failure_report (vault, agent_id, kind, target, saw, workaround, impact, created_at) values ({Vault}, {Agent}, 'test', 'test', 'test', 'test', 'test', {createdAt})");
    }

    private async Task SaveRetentionAsync(int toolCallDays, int dataAccessDays)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await GlobalSettings.SaveAsync(db, LogRetentionStore.SettingsKey, new { toolCallRetentionDays = toolCallDays, dataAccessRetentionDays = dataAccessDays }, CancellationToken.None);
    }

    private Task<int> DataAccessRowsAsync() => ScopedAsync(db => db.DataAccesses.CountAsync(row => row.AgentId == Agent));

    private Task<int> FailureReportRowsAsync() => ScopedAsync(db => db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from run_failure_report where agent_id = {Agent}").SingleAsync());

    private Task<int> RunToolCallRowsAsync() => ScopedAsync(db => db.RunToolCalls.CountAsync(row => row.AgentId == Agent));

    private async Task<List<int>> DataAccessAgesAsync()
    {
        var starts = await ScopedAsync(db => db.DataAccesses.Where(row => row.AgentId == Agent).Select(row => row.StartedAt).ToListAsync());

        return starts.Select(start => (int)Math.Round((DateTime.UtcNow - start).TotalDays)).Order().ToList();
    }

    private async Task RemoveSeededRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"delete from data_access where agent_id = {Agent}");
        await db.Database.ExecuteSqlAsync($"delete from run_failure_report where agent_id = {Agent}");
        await db.Database.ExecuteSqlAsync($"delete from run_tool_call where agent_id = {Agent}");
        await GlobalSettings.DeleteAsync(db, LogRetentionStore.SettingsKey, CancellationToken.None);

        if (foundOperations is not null)
            db.Configs.Add(new Config { Key = LogRetentionStore.SettingsKey, Value = foundOperations, UpdatedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    private async Task<T> ScopedAsync<T>(Func<PowerLoomDbContext, Task<T>> read)
    {
        using var scope = host.Host.Services.CreateScope();

        return await read(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
