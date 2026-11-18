using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so the test stores items as they were before it (the execution in data, the column
// empty), runs the migration's SQL steps and reads what each item holds. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowExecutionColumnMigrationTests(PowerLoomHost host)
{
    private const string Execution = "FX-MIG-COL-1";

    [Fact]
    public async Task Up_moves_the_execution_out_of_data_and_gives_a_finding_the_execution_of_its_task()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreItemsAsync(db);
        await RunSqlAsync(db, new FlowExecutionColumn().UpOperations);

        Assert.Equal(
            ["F-MIG-COL-LOOSE - -", "F-MIG-COL-OF-A FX-MIG-COL-1 {}", "F-MIG-COL-OF-PLAIN - {}", "XT-MIG-COL-A FX-MIG-COL-1 {\"flowNodeId\": \"plan\"}", "XT-MIG-COL-EMPTY - {}", "XT-MIG-COL-PLAIN - {}"],
            await ItemsAsync(db));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_puts_the_execution_back_in_data_of_a_task_and_leaves_a_finding_without_it()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreItemsAsync(db);
        await RunSqlAsync(db, new FlowExecutionColumn().UpOperations);
        await RunSqlAsync(db, new FlowExecutionColumn().DownOperations);

        Assert.Equal(
            ["XT-MIG-COL-A {\"flowNodeId\": \"plan\", \"flowExecutionId\": \"FX-MIG-COL-1\"}", "F-MIG-COL-OF-A {}"],
            await DataOfAsync(db, "XT-MIG-COL-A", "F-MIG-COL-OF-A"));
        await transaction.RollbackAsync();
    }

    // A: a node task of the execution; EMPTY: an empty marker; PLAIN: a task outside flows; three findings: of A, of PLAIN and of nothing.
    private static async Task StoreItemsAsync(PowerLoomDbContext db)
    {
        db.LocalItems.AddRange(
            Item("XT-MIG-COL-A", ItemKinds.Planning, null, """{"flowExecutionId":"FX-MIG-COL-1","flowNodeId":"plan"}"""),
            Item("XT-MIG-COL-EMPTY", ItemKinds.Planning, null, """{"flowExecutionId":""}"""),
            Item("XT-MIG-COL-PLAIN", ItemKinds.Planning, null, "{}"));
        await db.SaveChangesAsync();

        db.LocalItems.AddRange(
            Item("F-MIG-COL-OF-A", ItemKinds.Finding, "XT-MIG-COL-A", "{}"),
            Item("F-MIG-COL-OF-PLAIN", ItemKinds.Finding, "XT-MIG-COL-PLAIN", "{}"),
            Item("F-MIG-COL-LOOSE", ItemKinds.Finding, null, null));
        await db.SaveChangesAsync();
    }

    private static LocalItem Item(string id, string kind, string? parentId, string? data)
    {
        return new LocalItem { Id = id, Kind = kind, ParentId = parentId, Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Open, Assignee = "human", Data = data, HeldBy = "[]" };
    }

    private static Task<List<string>> ItemsAsync(PowerLoomDbContext db)
    {
        return db.Database.SqlQueryRaw<string>("SELECT id || ' ' || coalesce(flow_execution_id, '-') || ' ' || coalesce(data::text, '-') AS \"Value\" FROM local_item WHERE id LIKE '%-MIG-COL-%' ORDER BY id COLLATE \"C\"").ToListAsync();
    }

    private static Task<List<string>> DataOfAsync(PowerLoomDbContext db, params string[] ids)
    {
        return db.Database.SqlQueryRaw<string>("SELECT id || ' ' || data::text AS \"Value\" FROM local_item WHERE id = ANY(@ids) ORDER BY id COLLATE \"C\" DESC", new Npgsql.NpgsqlParameter("ids", ids)).ToListAsync();
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
        {
            await db.Database.ExecuteSqlRawAsync(WithoutFormatting(operation.Sql));
        }
    }

    // ExecuteSqlRaw formats its text, and the migration's SQL holds JSON braces.
    private static string WithoutFormatting(string sql) => sql.Replace("{", "{{").Replace("}", "}}");
}
