using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Configurations;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores executions as they were before it (no holds, the indexes dropped),
// runs the migration's SQL steps and reads what each execution holds. The transaction is rolled back, the indexes with it.
[Collection(PowerLoomCollection.Name)]
public sealed class OneActiveFlowExecutionMigrationTests(PowerLoomHost host)
{
    private const string FlowId = "FL-MIG-ONE-ACTIVE";
    private const int PbiId = 70431;

    [Fact]
    public async Task Up_gives_each_execution_its_target_and_lets_only_the_oldest_of_executions_already_active_together_hold_it()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlRawAsync($"DROP INDEX {FlowExecutionIndexes.ActivePbi}; DROP INDEX {FlowExecutionIndexes.ActiveItem}");
        await StoreAsync(db);
        await RunSqlAsync(db, new OneActiveFlowExecution().UpOperations);

        Assert.Equal(
            ["FX-MIG-OA-1 70431 -", "FX-MIG-OA-10 - -", "FX-MIG-OA-2 - MIG-OA-1", "FX-MIG-OA-3 70431 MIG-OA-1", "FX-MIG-OA-4 - MIG-OA-2", "FX-MIG-OA-9 - MIG-OA-3"],
            await HeldAsync(db));
        await transaction.RollbackAsync();
    }

    // 1: an old PBI execution, the oldest active one on the PBI; 2: a task execution on the PBI's task, active after it; 3: a done one on
    // the PBI; 4: an active one whose task has no PBI; 9 and 10: active on one task without a PBI, started at the same moment.
    private static async Task StoreAsync(PowerLoomDbContext db)
    {
        db.WorkItems.Add(new WorkItem { AdoId = PbiId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Migration PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        db.LocalItems.Add(TaskOf("MIG-OA-1", PbiId));
        db.LocalItems.Add(TaskOf("MIG-OA-2", null));
        db.LocalItems.Add(TaskOf("MIG-OA-3", null));
        await db.SaveChangesAsync();
        await db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition) VALUES ({FlowId}, {PowerLoomHost.Vault}, 'Migration one active', '{{\"nodes\": [], \"edges\": []}}'::jsonb)");
        await db.Database.ExecuteSqlAsync($$"""
            INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, pbi_id, item_id, status, started_at) VALUES
            ('FX-MIG-OA-1', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'pbi', {{PbiId}}, NULL, 'running', now() - interval '2 hours'),
            ('FX-MIG-OA-2', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'task', NULL, 'MIG-OA-1', 'running', now() - interval '1 hour'),
            ('FX-MIG-OA-3', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'task', NULL, 'MIG-OA-1', 'done', now() - interval '3 hours'),
            ('FX-MIG-OA-4', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'task', NULL, 'MIG-OA-2', 'running', now()),
            ('FX-MIG-OA-10', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'task', NULL, 'MIG-OA-3', 'running', '2026-11-01'),
            ('FX-MIG-OA-9', {{FlowId}}, 1, '{}'::jsonb, {{PowerLoomHost.Vault}}, 'task', NULL, 'MIG-OA-3', 'running', '2026-11-01')
            """);
    }

    private static LocalItem TaskOf(string id, int? pbiId) => new() { Id = id, Kind = "planning", PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" };

    private static Task<List<string>> HeldAsync(PowerLoomDbContext db)
    {
        return db.Database.SqlQueryRaw<string>("SELECT id || ' ' || coalesce(target_pbi_id::text, '-') || ' ' || coalesce(target_item_id, '-') AS \"Value\" FROM flow_execution WHERE id LIKE 'FX-MIG-OA-%' ORDER BY id").ToListAsync();
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(operation.Sql);
    }
}
