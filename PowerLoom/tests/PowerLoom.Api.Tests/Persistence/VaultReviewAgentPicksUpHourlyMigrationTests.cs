using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores the Vault review agent's cron as an install had it before,
// runs the migration's SQL and reads the cron back. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewAgentPicksUpHourlyMigrationTests(PowerLoomHost host)
{
    [Theory]
    [InlineData("15 6 * * *", "15 * * * *")]
    [InlineData("0 */2 * * *", "0 */2 * * *")]
    [InlineData("15 6 * * 1,4", "15 6 * * 1,4")]
    [InlineData("15 * * * *", "15 * * * *")]
    public async Task Up_moves_the_shipped_daily_cron_to_hourly_and_keeps_any_other(string stored, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentScheduleAsync(db, stored);
        await RunSqlAsync(db, new VaultReviewAgentPicksUpHourly().UpOperations);

        Assert.Equal(expected, await AgentScheduleAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Running_up_a_second_time_writes_nothing()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentScheduleAsync(db, "15 6 * * *");
        await RunSqlAsync(db, new VaultReviewAgentPicksUpHourly().UpOperations);
        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET updated_at = '2000-01-01' WHERE id = 'vault-review'");

        await RunSqlAsync(db, new VaultReviewAgentPicksUpHourly().UpOperations);

        Assert.Equal("15 * * * *", await AgentScheduleAsync(db));
        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND updated_at > '2001-01-01'").SingleAsync());
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_runs_without_the_agent_config_table()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE agent_config.agent RENAME TO agent_before_module");

        await RunSqlAsync(db, new VaultReviewAgentPicksUpHourly().UpOperations);

        await transaction.RollbackAsync();
    }

    private static Task SetAgentScheduleAsync(PowerLoomDbContext db, string schedule)
    {
        return db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(definition, '{{schedule}}', to_jsonb({schedule}::text)) WHERE id = 'vault-review'");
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

    private static Task<string> AgentScheduleAsync(PowerLoomDbContext db) => db.Database.SqlQueryRaw<string>("SELECT definition->>'schedule' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync();
}
