using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// A schedule has no zone of its own (user decision 2026-12-01): SchedulesFollowTheVaultZone drops the task schedules' zone column and strips
// the zone from the flows' stored schedules, so nothing is left that looks configurable. The database is at the latest migration, so the
// column is gone already; each test stores flows as the earlier version kept them, runs the migration's SQL and reads them back, and the
// transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class SchedulesFollowTheVaultZoneMigrationTests(PowerLoomHost host)
{
    private const string WithZone = "FL-MIG-ZONE-WITH";
    private const string WithoutZone = "FL-MIG-ZONE-WITHOUT";
    private const string NoSchedule = "FL-MIG-ZONE-NONE";
    private const string Definition = """{"nodes": [], "edges": []}""";

    [Fact]
    public async Task Up_drops_the_task_schedule_zone_column_and_the_database_has_none()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        var columns = await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'task_schedule' AND column_name = 'time_zone'").SingleAsync();

        Assert.Equal(0, columns);
        Assert.Equal("time_zone", Assert.Single(new SchedulesFollowTheVaultZone().UpOperations.OfType<DropColumnOperation>()).Name);
        Assert.Equal("time_zone", Assert.Single(new SchedulesFollowTheVaultZone().DownOperations.OfType<AddColumnOperation>()).Name);
    }

    [Fact]
    public async Task Up_clears_the_zone_of_a_flow_schedule_and_keeps_its_cron_and_when_it_was_saved()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithZone, """{"cron":"0 9 * * 1-5","timeZone":"Asia/Bangkok","savedAt":"2026-11-30T10:00:00Z"}""");
        await StoreFlowAsync(db, WithoutZone, """{"cron":"30 6 * * *","savedAt":"2026-11-30T10:00:00Z"}""");
        await StoreFlowAsync(db, NoSchedule, null);
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);

        Assert.Equal("""{"cron": "0 9 * * 1-5", "savedAt": "2026-11-30T10:00:00Z"}""", await ScheduleOfAsync(db, WithZone));
        Assert.Equal("""{"cron": "30 6 * * *", "savedAt": "2026-11-30T10:00:00Z"}""", await ScheduleOfAsync(db, WithoutZone));
        Assert.Equal("none", await ScheduleOfAsync(db, NoSchedule));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_changes_nothing_a_second_time_and_leaves_a_stored_value_that_is_no_object()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithZone, """{"cron":"0 9 * * *","timeZone":"UTC"}""");
        await StoreFlowAsync(db, WithoutZone, "\"oops\"");
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);

        Assert.Equal("""{"cron": "0 9 * * *"}""", await ScheduleOfAsync(db, WithZone));
        Assert.Equal("\"oops\"", await ScheduleOfAsync(db, WithoutZone));
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData("Creates its tasks daily at 21:00 your time and takes them up at 21:15.", "Creates its tasks daily at 21:00 and takes them up at 21:15.")]
    [InlineData("A description the user wrote.", "A description the user wrote.")]
    public async Task Up_takes_your_time_out_of_the_Vault_review_description_and_keeps_one_the_user_wrote(string stored, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(definition, '{{description}}', to_jsonb({stored}::text)) WHERE id = 'vault-review'");
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);

        Assert.Equal(expected, await db.Database.SqlQuery<string>($"SELECT definition->>'description' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync());
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData("Asia/Bangkok")]
    [InlineData("UTC")]
    public async Task Up_drops_the_zone_stored_on_an_agent_and_keeps_its_schedule(string zone)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(jsonb_set(definition, '{{schedule}}', '\"15 21 * * *\"'), '{{scheduleTimeZone}}', to_jsonb({zone}::text)) WHERE id = 'vault-review'");
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);
        await RunSqlAsync(db, new SchedulesFollowTheVaultZone().UpOperations);

        Assert.Equal("15 21 * * *|false", await db.Database.SqlQuery<string>($"SELECT (definition->>'schedule') || '|' || jsonb_exists(definition, 'scheduleTimeZone')::text AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync());
        await transaction.RollbackAsync();
    }

    private static Task StoreFlowAsync(PowerLoomDbContext db, string id, string? schedule)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition, schedule) VALUES ({id}, {PowerLoomHost.Vault}, {id}, {Definition}::jsonb, {schedule}::jsonb)");
    }

    private static Task<string> ScheduleOfAsync(PowerLoomDbContext db, string id)
    {
        return db.Database.SqlQuery<string>($"SELECT coalesce(schedule::text, 'none') AS \"Value\" FROM flow WHERE id = {id}").SingleAsync();
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
        {
            await db.Database.ExecuteSqlRawAsync(AsRawSql(operation.Sql));
        }
    }

    // The migrator runs the SQL as written; ExecuteSqlRaw reads braces as placeholders.
    private static string AsRawSql(string sql) => sql.Replace("{", "{{").Replace("}", "}}");
}
