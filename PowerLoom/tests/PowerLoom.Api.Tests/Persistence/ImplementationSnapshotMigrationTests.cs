using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Persistence;

[Collection(PowerLoomCollection.Name)]
public sealed class ImplementationSnapshotMigrationTests(PowerLoomHost host)
{
    private const int Pbi = 69102;
    private const string TaskId = "DT-69102";

    [Fact]
    public async Task An_implementation_version_of_inspect_schema_1_is_stored_with_its_plan_version()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedPbiAsync(db);
        await InsertSnapshotAsync(db, version: 1, schemaVersion: 1);

        var planVersion = await db.Database.SqlQueryRaw<int>("SELECT plan_version AS \"Value\" FROM implementation_snapshot WHERE pbi_id = {0}", Pbi).SingleAsync();

        Assert.Equal(3, planVersion);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Another_inspect_schema_version_is_refused()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedPbiAsync(db);

        var error = await Assert.ThrowsAsync<PostgresException>(() => InsertSnapshotAsync(db, version: 1, schemaVersion: 2));

        Assert.Equal(PostgresErrorCodes.CheckViolation, error.SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_pbi_has_one_implementation_per_version()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedPbiAsync(db);
        await InsertSnapshotAsync(db, version: 1, schemaVersion: 1);

        var error = await Assert.ThrowsAsync<PostgresException>(() => InsertSnapshotAsync(db, version: 1, schemaVersion: 1));

        Assert.Equal(PostgresErrorCodes.UniqueViolation, error.SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_plan_keeps_the_pbi_content_hash_it_was_made_from()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedPbiAsync(db);
        await db.Database.ExecuteSqlRawAsync(
            "INSERT INTO planning_snapshot (pbi_id, version, schema_version, inspect, plan, pbi_content_hash) VALUES ({0}, 1, 1, '{{}}'::jsonb, '{{}}'::jsonb, 'h1')",
            Pbi);

        var hash = await db.Database.SqlQueryRaw<string>("SELECT pbi_content_hash AS \"Value\" FROM planning_snapshot WHERE pbi_id = {0}", Pbi).SingleAsync();

        Assert.Equal("h1", hash);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_build_of_a_task_without_a_pbi_is_stored_under_the_task()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedTaskAsync(db);
        await InsertOwnedSnapshotAsync(db, pbi: null, task: TaskId, version: 1);

        var planVersion = await db.Database.SqlQueryRaw<int>("SELECT plan_version AS \"Value\" FROM implementation_snapshot WHERE task_id = {0} AND pbi_id IS NULL", TaskId).SingleAsync();

        Assert.Equal(3, planVersion);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_snapshot_of_both_a_pbi_and_a_task_is_refused()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedPbiAsync(db);
        await SeedTaskAsync(db);

        var error = await Assert.ThrowsAsync<PostgresException>(() => InsertOwnedSnapshotAsync(db, pbi: Pbi, task: TaskId, version: 1));

        Assert.Equal(PostgresErrorCodes.CheckViolation, error.SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_snapshot_of_neither_a_pbi_nor_a_task_is_refused()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        var error = await Assert.ThrowsAsync<PostgresException>(() => InsertOwnedSnapshotAsync(db, pbi: null, task: null, version: 1));

        Assert.Equal(PostgresErrorCodes.CheckViolation, error.SqlState);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task A_task_has_one_implementation_per_version()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await SeedTaskAsync(db);
        await InsertOwnedSnapshotAsync(db, pbi: null, task: TaskId, version: 1);

        var error = await Assert.ThrowsAsync<PostgresException>(() => InsertOwnedSnapshotAsync(db, pbi: null, task: TaskId, version: 1));

        Assert.Equal(PostgresErrorCodes.UniqueViolation, error.SqlState);
        await transaction.RollbackAsync();
    }

    private static async Task SeedPbiAsync(PowerLoomDbContext db)
    {
        ReviewFixSeed.Pbi(db, Pbi, PowerLoomHost.Vault);

        await db.SaveChangesAsync();
    }

    private static Task<int> InsertSnapshotAsync(PowerLoomDbContext db, int version, int schemaVersion)
    {
        return db.Database.ExecuteSqlRawAsync(
            "INSERT INTO implementation_snapshot (pbi_id, version, schema_version, inspect, build, plan_version) VALUES ({0}, {1}, {2}, '{{}}'::jsonb, '{{}}'::jsonb, 3)",
            Pbi, version, schemaVersion);
    }

    private static async Task SeedTaskAsync(PowerLoomDbContext db)
    {
        ReviewFixSeed.Item(db, TaskId, PowerLoomHost.Vault, ItemKinds.Planning);

        await db.SaveChangesAsync();
    }

    private static Task<int> InsertOwnedSnapshotAsync(PowerLoomDbContext db, int? pbi, string? task, int version)
    {
        return db.Database.ExecuteSqlAsync(
            $"INSERT INTO implementation_snapshot (pbi_id, task_id, version, schema_version, inspect, build, plan_version) VALUES ({pbi}, {task}, {version}, 1, '{{}}'::jsonb, '{{}}'::jsonb, 3)");
    }
}
