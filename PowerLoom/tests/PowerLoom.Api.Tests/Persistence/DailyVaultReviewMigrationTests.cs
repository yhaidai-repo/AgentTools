using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores vaults and schedules as an install had them before it
// (twice-weekly crons, a schedule switched off, vaults without one), runs the migration's SQL steps and reads the
// schedules and the Vault review agent's cron. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class DailyVaultReviewMigrationTests(PowerLoomHost host)
{
    private const string Daily = "0 6 * * *";
    private const string TwiceWeekly = "0 6 * * 1,4";
    private const string Enabled = "mig-daily-enabled";
    private const string SwitchedOff = "mig-daily-switched-off";
    private const string Missing = "mig-daily-missing";
    private const string Deleted = "mig-daily-deleted";
    private const string Removed = "mig-daily-removed";

    [Fact]
    public async Task Up_makes_every_vault_review_schedule_daily_and_keeps_a_switched_off_one_off()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new DailyVaultReview().UpOperations);

        Assert.Equal($"{Daily}|t", await ScheduleOfAsync(db, Enabled));
        Assert.Equal($"{Daily}|f", await ScheduleOfAsync(db, SwitchedOff));
        await transaction.RollbackAsync();
    }

    // A deleted schedule leaves no row, so it comes back like one never made; a removed vault gets one when it is restored.
    [Fact]
    public async Task Up_gives_an_active_vault_without_one_the_daily_schedule_also_after_a_delete_but_not_a_removed_vault()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new DailyVaultReview().UpOperations);

        Assert.Equal($"{Daily}|t", await ScheduleOfAsync(db, Missing));
        Assert.Equal($"{Daily}|t", await ScheduleOfAsync(db, Deleted));
        Assert.Equal("Vault review schedule|*|[]|true", await TextAsync(db, $"SELECT name || '|' || agent_id || '|' || (params->'repos')::text || '|' || (params->>'description' LIKE 'Review the vault:%' AND params->'pbiId' = 'null'::jsonb)::text AS \"Value\" FROM task_schedule WHERE vault = '{Missing}'"));
        Assert.Equal(0, await CountAsync(db, $"SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE vault = '{Removed}'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Running_up_a_second_time_writes_nothing()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await SetAgentScheduleAsync(db, "15 6 * * 1,4");
        await RunSqlAsync(db, new DailyVaultReview().UpOperations);
        await MarkWrittenLongAgoAsync(db);
        var schedules = await CountAsync(db, "SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE task_type = 'vault-review'");

        await RunSqlAsync(db, new DailyVaultReview().UpOperations);

        Assert.Equal(schedules, await CountAsync(db, "SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE task_type = 'vault-review'"));
        Assert.Equal(0, await CountAsync(db, "SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE task_type = 'vault-review' AND updated_at > '2001-01-01'"));
        Assert.Equal(0, await CountAsync(db, "SELECT count(*)::int AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND updated_at > '2001-01-01'"));
        Assert.Equal("15 6 * * *", await AgentScheduleAsync(db));
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData("15 6 * * 1,4", "15 6 * * *")]
    [InlineData("0 */2 * * *", "0 */2 * * *")]
    public async Task Up_moves_the_agent_s_shipped_cron_to_daily_and_keeps_one_the_user_chose(string stored, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentScheduleAsync(db, stored);
        await RunSqlAsync(db, new DailyVaultReview().UpOperations);

        Assert.Equal(expected, await AgentScheduleAsync(db));
        await transaction.RollbackAsync();
    }

    // A new database: the AgentConfig module makes its table after PowerLoom's migrations, and seeds the daily cron.
    [Fact]
    public async Task Up_runs_without_the_agent_config_table()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE agent_config.agent RENAME TO agent_before_module");
        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new DailyVaultReview().UpOperations);

        Assert.Equal($"{Daily}|t", await ScheduleOfAsync(db, Missing));
        await transaction.RollbackAsync();
    }

    private static async Task StoreVaultsAsync(PowerLoomDbContext db)
    {
        foreach (var vault in new[] { Enabled, SwitchedOff, Missing, Deleted })
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({vault}, '{{}}'::jsonb)");
        }

        await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features, removed_at) VALUES ({Removed}, '{{}}'::jsonb, now())");
        await StoreScheduleAsync(db, Enabled, true);
        await StoreScheduleAsync(db, SwitchedOff, false);
        await StoreScheduleAsync(db, Deleted, true);
        await db.Database.ExecuteSqlAsync($"DELETE FROM task_schedule WHERE vault = {Deleted}");
    }

    private static Task StoreScheduleAsync(PowerLoomDbContext db, string vault, bool enabled)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, task_type, vault, cron, enabled) VALUES ('Vault review schedule', '*', 'vault-review', {vault}, {TwiceWeekly}, {enabled})");
    }

    private static Task SetAgentScheduleAsync(PowerLoomDbContext db, string schedule)
    {
        return db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(definition, '{{schedule}}', to_jsonb({schedule}::text)) WHERE id = 'vault-review'");
    }

    private static async Task MarkWrittenLongAgoAsync(PowerLoomDbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("UPDATE task_schedule SET updated_at = '2000-01-01' WHERE task_type = 'vault-review'");
        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET updated_at = '2000-01-01' WHERE id = 'vault-review'");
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

    private static Task<string> ScheduleOfAsync(PowerLoomDbContext db, string vault)
    {
        return TextAsync(db, $"SELECT string_agg(cron || '|' || CASE WHEN enabled THEN 't' ELSE 'f' END, ',') AS \"Value\" FROM task_schedule WHERE vault = '{vault}' AND task_type = 'vault-review'");
    }

    private static Task<string> AgentScheduleAsync(PowerLoomDbContext db) => TextAsync(db, "SELECT definition->>'schedule' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'");

    private static Task<string> TextAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<string>(sql).SingleAsync();

    private static Task<int> CountAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<int>(sql).SingleAsync();
}
