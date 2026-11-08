using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration (no flow columns on the schedule tables), so the test adds the old columns back
// with SQL inside a transaction, stores a schedule of a flow, a plain schedule and an execution a schedule started, runs
// the migration's SQL step and reads what is left. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class RemoveFlowSchedulesMigrationTests(PowerLoomHost host)
{
    private const string FlowId = "FL-MIG-SCHED";
    private const string ExecutionId = "FX-MIG-SCHED";
    private const string Definition = """{"nodes": [], "edges": []}""";

    [Fact]
    public async Task Up_deletes_the_schedules_that_run_a_flow_and_keeps_the_task_schedules_and_the_executions()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await RestoreOldColumnsAsync(db);
        await StoreSchedulesAndExecutionAsync(db);
        await RunSqlAsync(db, new RemoveFlowSchedules().UpOperations);

        Assert.Equal("Plain report", await TextAsync(db, $"SELECT string_agg(name, ',' ORDER BY name) AS \"Value\" FROM task_schedule WHERE vault = '{PowerLoomHost.Vault}'"));
        Assert.Equal(ExecutionId, await TextAsync(db, $"SELECT id AS \"Value\" FROM flow_execution WHERE flow_id = '{FlowId}'"));
        await transaction.RollbackAsync();
    }

    private static async Task RestoreOldColumnsAsync(PowerLoomDbContext db)
    {
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE task_schedule ADD COLUMN flow_id text REFERENCES flow(id) ON DELETE RESTRICT");
        await db.Database.ExecuteSqlRawAsync("ALTER TABLE flow_execution ADD COLUMN schedule_id integer REFERENCES task_schedule(id) ON DELETE SET NULL");
    }

    private static async Task StoreSchedulesAndExecutionAsync(PowerLoomDbContext db)
    {
        await db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition) VALUES ({FlowId}, {PowerLoomHost.Vault}, 'Migration schedule flow', {Definition}::jsonb)");
        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, flow_id) VALUES ('Flow report', '*', {PowerLoomHost.Vault}, '0 7 * * 1', {FlowId})");
        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, vault, cron, task_type) VALUES ('Plain report', '*', {PowerLoomHost.Vault}, '0 7 * * 1', 'research')");
        await db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, status, schedule_id) VALUES ({ExecutionId}, {FlowId}, 1, {Definition}::jsonb, {PowerLoomHost.Vault}, 'task', 'done', (SELECT id FROM task_schedule WHERE name = 'Flow report'))");
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(operation.Sql);
    }

    private static Task<string> TextAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<string>(sql).SingleAsync();
}
