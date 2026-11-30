using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores vaults, their review schedules and the Vault review agent as an install had
// them (06:00 UTC, no zone), runs the migration's SQL and reads them back. The transaction is rolled back. Asia/Bangkok is UTC+7, so
// 21:00 there is 14:00 UTC.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewEveningLocalTimeMigrationTests(PowerLoomHost host)
{
    // Digits first, so the agent's zone (the first vault's) is this test's, whatever other vaults the database holds.
    private const string Zoned = "00-evening-zoned";
    private const string Plain = "00-evening-plain";
    private const string Custom = "00-evening-custom";
    private const string Chosen = "00-evening-chosen";
    private const string Bangkok = "Asia/Bangkok";

    private static readonly DateTimeOffset NineInTheEvening = new(2026, 12, 1, 14, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Up_moves_the_old_default_schedule_to_21_00_in_the_vault_s_Work_hours_zone()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);

        var zoned = await ScheduleOfAsync(db, Zoned);

        Assert.Equal(("0 21 * * *", Bangkok), zoned);
        Assert.True(CronDue.IsDue(zoned.Cron, NineInTheEvening, zoned.Zone));
        Assert.Equal(("0 21 * * *", (string?)null), await ScheduleOfAsync(db, Plain));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_keeps_a_schedule_the_user_changed()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);

        Assert.Equal(("30 7 * * 1", (string?)null), await ScheduleOfAsync(db, Custom));
        Assert.Equal(("0 6 * * *", "Europe/Kyiv"), await ScheduleOfAsync(db, Chosen));
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData("0 6 * * *", "15 21 * * *", true)]
    [InlineData("15 6 * * *", "15 21 * * *", true)]
    [InlineData("15 * * * *", "15 21 * * *", true)]
    [InlineData("0 */2 * * *", "0 */2 * * *", false)]
    [InlineData("15 6 * * 1,4", "15 6 * * 1,4", false)]
    [InlineData("15 21 * * *", "15 21 * * *", false)]
    public async Task Up_moves_the_agent_s_shipped_crons_to_21_15_in_the_vaults_zone_and_keeps_a_custom_one(string stored, string expected, bool isMoved)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await SetAgentScheduleAsync(db, stored);
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);

        Assert.Equal(expected, await AgentScheduleAsync(db));
        Assert.Equal(isMoved ? Bangkok : null, await AgentZoneAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_runs_a_second_time_without_changing_anything_and_without_the_agent_config_table()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await SetAgentScheduleAsync(db, "0 6 * * *");
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);
        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET updated_at = '2000-01-01' WHERE id = 'vault-review'");
        await db.Database.ExecuteSqlRawAsync("UPDATE task_schedule SET updated_at = '2000-01-01' WHERE vault LIKE '00-evening-%'");

        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);

        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND updated_at > '2001-01-01'").SingleAsync());
        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE vault LIKE '00-evening-%' AND updated_at > '2001-01-01'").SingleAsync());

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE agent_config.agent RENAME TO agent_before_module");
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_puts_the_UTC_crons_back_and_drops_the_agent_s_zone()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await SetAgentScheduleAsync(db, "0 6 * * *");
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().UpOperations);
        await RunSqlAsync(db, new VaultReviewEveningLocalTime().DownOperations);

        Assert.Equal(("0 6 * * *", (string?)null), await ScheduleOfAsync(db, Zoned));
        Assert.Equal("15 6 * * *", await AgentScheduleAsync(db));
        Assert.Null(await AgentZoneAsync(db));
        await transaction.RollbackAsync();
    }

    private static async Task StoreVaultsAsync(PowerLoomDbContext db)
    {
        foreach (var vault in new[] { Zoned, Plain, Custom, Chosen })
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({vault}, '{{}}'::jsonb)");
        }

        var key = $"vault:{Zoned}:workHours";
        var hours = $$"""{"timeZone":"{{Bangkok}}"}""";

        await db.Database.ExecuteSqlAsync($"INSERT INTO config (key, value) VALUES ({key}, {hours}::jsonb)");
        await StoreScheduleAsync(db, Zoned, "0 6 * * *", null);
        await StoreScheduleAsync(db, Plain, "0 6 * * *", null);
        await StoreScheduleAsync(db, Custom, "30 7 * * 1", null);
        await StoreScheduleAsync(db, Chosen, "0 6 * * *", "Europe/Kyiv");
    }

    // SchedulesFollowTheVaultZone dropped the column, so the test puts it back inside its transaction, as the earlier migration left it.
    private static async Task StoreScheduleAsync(PowerLoomDbContext db, string vault, string cron, string? zone)
    {
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE task_schedule ADD COLUMN IF NOT EXISTS time_zone text");
        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, task_type, vault, cron, time_zone, enabled) VALUES ('Vault review schedule', '*', 'vault-review', {vault}, {cron}, {zone}, true)");
    }

    private static Task SetAgentScheduleAsync(PowerLoomDbContext db, string schedule)
    {
        return db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(definition - 'scheduleTimeZone', '{{schedule}}', to_jsonb({schedule}::text)) WHERE id = 'vault-review'");
    }

    private static async Task<(string Cron, string? Zone)> ScheduleOfAsync(PowerLoomDbContext db, string vault)
    {
        var joined = await db.Database.SqlQuery<string>($"SELECT cron || '|' || coalesce(time_zone, '') AS \"Value\" FROM task_schedule WHERE vault = {vault}").SingleAsync();
        var parts = joined.Split('|');

        return (parts[0], parts[1] == "" ? null : parts[1]);
    }

    private static Task<string> AgentScheduleAsync(PowerLoomDbContext db) => db.Database.SqlQueryRaw<string>("SELECT definition->>'schedule' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync();

    private static async Task<string?> AgentZoneAsync(PowerLoomDbContext db)
    {
        var zones = await db.Database.SqlQueryRaw<string>("SELECT definition->>'scheduleTimeZone' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND definition->>'scheduleTimeZone' IS NOT NULL").ToListAsync();

        return zones.SingleOrDefault();
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
        {
            await db.Database.ExecuteSqlRawAsync(AsRawSql(operation.Sql));
        }
    }

    // The migrator runs the SQL as written; ExecuteSqlRaw reads braces (the JSON in it) as placeholders.
    private static string AsRawSql(string sql) => sql.Replace("{", "{{").Replace("}", "}}");
}
