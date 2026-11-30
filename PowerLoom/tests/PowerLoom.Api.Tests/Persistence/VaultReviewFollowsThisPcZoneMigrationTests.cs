using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// A review that VaultReviewEveningLocalTime set from the UTC fallback moves to the zone the vault really has (user decision 2026-12-01):
// the one it chose in its Work hours, else the PC's. The database is at the latest migration, so each test stores vaults, their review
// schedules and the Vault review agent as the earlier migration left them, runs this migration's SQL and reads them back; the transaction
// is rolled back. Asia/Bangkok is UTC+7, so 21:00 there is 14:00 UTC.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewFollowsThisPcZoneMigrationTests(PowerLoomHost host)
{
    // Digits first, so the agent's zone (the first vault's) is this test's, whatever other vaults the database holds.
    private const string First = "00-pcz-first";
    private const string Plain = "00-pcz-plain";
    private const string ShippedHours = "00-pcz-shipped";
    private const string KyivHours = "00-pcz-kyiv";
    private const string UtcOwnHours = "00-pcz-utc-own";
    private const string Custom = "00-pcz-custom";
    private const string Chosen = "00-pcz-chosen";
    private const string Bangkok = "Asia/Bangkok";
    private const string Kyiv = "Europe/Kyiv";
    private const string ShippedJson = """{"timeZone":"UTC","days":[1,2,3,4,5],"start":"09:00","end":"17:00"}""";
    private const string NineInTheEvening = "0 21 * * *";

    private static readonly DateTimeOffset NineInBangkok = new(2026, 12, 1, 14, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Up_moves_a_review_set_from_the_UTC_fallback_to_the_vault_s_zone_or_the_PC_s()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);

        var plain = await ScheduleOfAsync(db, Plain);

        Assert.Equal((NineInTheEvening, Bangkok), plain);
        Assert.True(CronDue.IsDue(plain.Cron, NineInBangkok, plain.Zone));
        Assert.Equal((NineInTheEvening, Bangkok), await ScheduleOfAsync(db, ShippedHours));
        Assert.Equal((NineInTheEvening, Kyiv), await ScheduleOfAsync(db, KyivHours));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_keeps_what_the_user_chose()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);

        Assert.Equal((NineInTheEvening, "UTC"), await ScheduleOfAsync(db, UtcOwnHours));
        Assert.Equal(("30 7 * * 1", (string?)null), await ScheduleOfAsync(db, Custom));
        Assert.Equal((NineInTheEvening, Kyiv), await ScheduleOfAsync(db, Chosen));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_without_a_PC_zone_PostgreSQL_knows_moves_only_the_vaults_that_chose_a_zone()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone("Nowhere/Land").UpOperations);
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(null).UpOperations);

        Assert.Equal((NineInTheEvening, (string?)null), await ScheduleOfAsync(db, Plain));
        Assert.Equal((NineInTheEvening, "UTC"), await ScheduleOfAsync(db, ShippedHours));
        Assert.Equal((NineInTheEvening, Kyiv), await ScheduleOfAsync(db, KyivHours));
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData(ShippedJson, "15 21 * * *", "UTC", null)]
    [InlineData(null, "15 21 * * *", "UTC", null)]
    [InlineData("""{"timeZone":"Europe/Kyiv"}""", "15 21 * * *", "UTC", "UTC")]
    [InlineData(ShippedJson, "15 21 * * *", Kyiv, Kyiv)]
    [InlineData(ShippedJson, "0 */2 * * *", "UTC", "UTC")]
    public async Task Up_drops_the_agent_s_UTC_zone_only_when_the_first_vault_chose_no_hours(string? firstHours, string schedule, string storedZone, string? expectedZone)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({First}, '{{}}'::jsonb)");

        if (firstHours is not null)
            await StoreWorkHoursAsync(db, First, firstHours);

        await SetAgentAsync(db, schedule, storedZone);
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);

        Assert.Equal(expectedZone, await AgentZoneAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_runs_a_second_time_without_changing_anything_and_without_the_agent_config_table()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreVaultsAsync(db);
        await SetAgentAsync(db, "15 21 * * *", "UTC");
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);
        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET updated_at = '2000-01-01' WHERE id = 'vault-review'");
        await db.Database.ExecuteSqlRawAsync("UPDATE task_schedule SET updated_at = '2000-01-01' WHERE vault LIKE '00-pcz-%'");

        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);

        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND updated_at > '2001-01-01'").SingleAsync());
        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM task_schedule WHERE vault LIKE '00-pcz-%' AND updated_at > '2001-01-01'").SingleAsync());

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE agent_config.agent RENAME TO agent_before_module");
        await RunSqlAsync(db, new VaultReviewFollowsThisPcZone(Bangkok).UpOperations);
        await transaction.RollbackAsync();
    }

    private static async Task StoreVaultsAsync(PowerLoomDbContext db)
    {
        foreach (var vault in new[] { First, Plain, ShippedHours, KyivHours, UtcOwnHours, Custom, Chosen })
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO vault (name, features) VALUES ({vault}, '{{}}'::jsonb)");
        }

        await StoreWorkHoursAsync(db, ShippedHours, ShippedJson);
        await StoreWorkHoursAsync(db, KyivHours, $$"""{"timeZone":"{{Kyiv}}"}""");
        await StoreWorkHoursAsync(db, UtcOwnHours, """{"timeZone":"UTC","start":"08:00"}""");
        await StoreWorkHoursAsync(db, Custom, ShippedJson);
        await StoreWorkHoursAsync(db, Chosen, ShippedJson);
        await StoreScheduleAsync(db, Plain, NineInTheEvening, null);
        await StoreScheduleAsync(db, ShippedHours, NineInTheEvening, "UTC");
        await StoreScheduleAsync(db, KyivHours, NineInTheEvening, null);
        await StoreScheduleAsync(db, UtcOwnHours, NineInTheEvening, "UTC");
        await StoreScheduleAsync(db, Custom, "30 7 * * 1", null);
        await StoreScheduleAsync(db, Chosen, NineInTheEvening, Kyiv);
    }

    private static Task StoreWorkHoursAsync(PowerLoomDbContext db, string vault, string json)
    {
        var key = $"vault:{vault}:workHours";

        return db.Database.ExecuteSqlAsync($"INSERT INTO config (key, value) VALUES ({key}, {json}::jsonb)");
    }

    // SchedulesFollowTheVaultZone dropped the column, so the test puts it back inside its transaction, as the earlier migration left it.
    private static async Task StoreScheduleAsync(PowerLoomDbContext db, string vault, string cron, string? zone)
    {
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE task_schedule ADD COLUMN IF NOT EXISTS time_zone text");
        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, task_type, vault, cron, time_zone, enabled) VALUES ('Vault review schedule', '*', 'vault-review', {vault}, {cron}, {zone}, true)");
    }

    private static Task SetAgentAsync(PowerLoomDbContext db, string schedule, string zone)
    {
        return db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(jsonb_set(definition, '{{schedule}}', to_jsonb({schedule}::text)), '{{scheduleTimeZone}}', to_jsonb({zone}::text)) WHERE id = 'vault-review'");
    }

    private static async Task<(string Cron, string? Zone)> ScheduleOfAsync(PowerLoomDbContext db, string vault)
    {
        var joined = await db.Database.SqlQuery<string>($"SELECT cron || '|' || coalesce(time_zone, '') AS \"Value\" FROM task_schedule WHERE vault = {vault}").SingleAsync();
        var parts = joined.Split('|');

        return (parts[0], parts[1] == "" ? null : parts[1]);
    }

    private static async Task<string?> AgentZoneAsync(PowerLoomDbContext db)
    {
        var zones = await db.Database.SqlQueryRaw<string>("SELECT definition->>'scheduleTimeZone' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND definition->>'scheduleTimeZone' IS NOT NULL").ToListAsync();

        return zones.SingleOrDefault();
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE task_schedule ADD COLUMN IF NOT EXISTS time_zone text");

        foreach (var operation in operations.OfType<SqlOperation>())
        {
            await db.Database.ExecuteSqlRawAsync(AsRawSql(operation.Sql));
        }
    }

    // The migrator runs the SQL as written; ExecuteSqlRaw reads braces (the JSON in it) as placeholders.
    private static string AsRawSql(string sql) => sql.Replace("{", "{{").Replace("}", "}}");
}
