using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores the Vault review agent's cron and batch size as an install had them,
// runs the migration's SQL and reads them back. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class VaultReviewPicksUpDailyForEveryVaultMigrationTests(PowerLoomHost host)
{
    [Theory]
    [InlineData("15 * * * *", "15 6 * * *")]
    [InlineData("0 6 * * *", "0 6 * * *")]
    [InlineData("15 6 * * *", "15 6 * * *")]
    [InlineData("0 */2 * * *", "0 */2 * * *")]
    [InlineData("15 6 * * 1,4", "15 6 * * 1,4")]
    public async Task Up_takes_the_hourly_cron_back_to_daily_and_keeps_any_other(string stored, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentAsync(db, stored, batchSize: 3);
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        Assert.Equal(expected, await AgentScheduleAsync(db));
        await transaction.RollbackAsync();
    }

    [Theory]
    [InlineData(1, "5")]
    [InlineData(2, "2")]
    [InlineData(5, "5")]
    [InlineData(12, "12")]
    public async Task Up_raises_the_old_default_batch_size_and_keeps_one_the_user_chose(int stored, string expected)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentAsync(db, "0 6 * * *", stored);
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        Assert.Equal(expected, await AgentBatchSizeAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_sets_the_batch_size_of_an_agent_that_stored_none()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET definition = definition - 'options' WHERE id = 'vault-review'");
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        Assert.Equal("5", await AgentBatchSizeAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_keeps_the_agent_s_other_options()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentAsync(db, "0 6 * * *", batchSize: 1);
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        Assert.Equal("40", await db.Database.SqlQueryRaw<string>("SELECT definition->'options'->>'staleDays' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync());
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Running_up_a_second_time_writes_nothing()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentAsync(db, "15 * * * *", batchSize: 1);
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);
        await db.Database.ExecuteSqlRawAsync("UPDATE agent_config.agent SET updated_at = '2000-01-01' WHERE id = 'vault-review'");

        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        Assert.Equal("15 6 * * *", await AgentScheduleAsync(db));
        Assert.Equal("5", await AgentBatchSizeAsync(db));
        Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review' AND updated_at > '2001-01-01'").SingleAsync());
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_puts_the_batch_size_of_one_back_and_leaves_the_cron()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SetAgentAsync(db, "15 6 * * *", batchSize: 5);
        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().DownOperations);

        Assert.Equal("1", await AgentBatchSizeAsync(db));
        Assert.Equal("15 6 * * *", await AgentScheduleAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_runs_without_the_agent_config_table()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync("ALTER TABLE agent_config.agent RENAME TO agent_before_module");

        await RunSqlAsync(db, new VaultReviewPicksUpDailyForEveryVault().UpOperations);

        await transaction.RollbackAsync();
    }

    private static Task SetAgentAsync(PowerLoomDbContext db, string schedule, int batchSize)
    {
        return db.Database.ExecuteSqlAsync($"UPDATE agent_config.agent SET definition = jsonb_set(jsonb_set(definition, '{{schedule}}', to_jsonb({schedule}::text)), '{{options}}', jsonb_build_object('batchSize', {batchSize}, 'staleDays', 40)) WHERE id = 'vault-review'");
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

    private static Task<string> AgentBatchSizeAsync(PowerLoomDbContext db) => db.Database.SqlQueryRaw<string>("SELECT definition->'options'->>'batchSize' AS \"Value\" FROM agent_config.agent WHERE id = 'vault-review'").SingleAsync();
}
