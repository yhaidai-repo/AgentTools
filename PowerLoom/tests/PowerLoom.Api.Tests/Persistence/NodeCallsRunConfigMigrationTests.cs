using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration, so each test stores tasks with the run config of the old shape (nextStep), runs
// the migration's SQL steps (Up, or Down for the way back) and reads the run configs. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class NodeCallsRunConfigMigrationTests(PowerLoomHost host)
{
    private const string FlowId = "FL-MIG-CALLS";
    private const string ExecutionId = "FX-MIG-CALLS";

    // plan → build (required), plan → scout (optional), build → review (required), review → build (optional: a hand-back loop).
    private const string Definition = """
        {"nodes": [{"id": "plan", "type": "agent", "agent": "planner", "kind": "planning", "title": "Plan", "position": {"x": 0, "y": 0}},
                   {"id": "build", "type": "agent", "agent": "builder", "kind": "implement", "title": "Build", "position": {"x": 1, "y": 0}},
                   {"id": "scout", "type": "agent", "agent": "scout", "kind": "research", "title": "Research", "position": {"x": 1, "y": 1}},
                   {"id": "review", "type": "agent", "agent": "reviewer", "kind": "review", "title": "Review", "position": {"x": 2, "y": 0}}],
         "edges": [{"id": "e1", "from": "plan", "to": "build", "kind": "required"},
                   {"id": "e2", "from": "plan", "to": "scout", "kind": "optional"},
                   {"id": "e3", "from": "build", "to": "review", "kind": "required"},
                   {"id": "e4", "from": "review", "to": "build", "kind": "optional"}]}
        """;

    [Fact]
    public async Task Up_gives_an_open_node_task_its_calls_from_the_executions_definition_and_drops_nextStep()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreTasksAsync(db);
        await RunSqlAsync(db, new NodeCallsRunConfig().UpOperations);

        Assert.Equal(("implement,research", "implement", false), await ConfigAsync(db, "plan"));
        Assert.Equal(("review,planning", "review", false), await ConfigAsync(db, "build"));
        Assert.Equal(("implement", "", false), await ConfigAsync(db, "review"));
        Assert.Equal("auto", await TextAsync(db, "SELECT data -> 'runConfig' ->> 'approval' AS \"Value\" FROM local_item WHERE id = 'XT-MIG-BUILD'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_leaves_a_closed_task_alone_and_only_drops_nextStep_from_an_open_task_outside_a_flow()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreTasksAsync(db);
        await RunSqlAsync(db, new NodeCallsRunConfig().UpOperations);

        Assert.Equal("flow", await TextAsync(db, "SELECT data -> 'runConfig' ->> 'nextStep' AS \"Value\" FROM local_item WHERE id = 'XT-MIG-DONE'"));
        Assert.Equal(("planning", "", false), await ConfigOfAsync(db, "XT-MIG-PLAIN"));
        Assert.Equal("{}", await TextAsync(db, "SELECT data::text AS \"Value\" FROM local_item WHERE id = 'XT-MIG-AGENT'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_puts_nextStep_back_and_takes_the_required_calls_out_of_createTasks()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreTasksAsync(db);
        await RunSqlAsync(db, new NodeCallsRunConfig().UpOperations);
        await RunSqlAsync(db, new NodeCallsRunConfig().DownOperations);

        Assert.Equal("flow", await TextAsync(db, "SELECT data -> 'runConfig' ->> 'nextStep' AS \"Value\" FROM local_item WHERE id = 'XT-MIG-PLAN'"));
        Assert.Equal("research", await TextAsync(db, KindsSql("XT-MIG-PLAN", "createTasks")));
        Assert.Equal("planning", await TextAsync(db, KindsSql("XT-MIG-BUILD", "createTasks")));
        Assert.Equal("false", await TextAsync(db, "SELECT (data -> 'runConfig' ->> 'mustHandOff' IS NOT NULL)::text AS \"Value\" FROM local_item WHERE id = 'XT-MIG-PLAN'"));
        await transaction.RollbackAsync();
    }

    private static async Task StoreTasksAsync(PowerLoomDbContext db)
    {
        await db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition) VALUES ({FlowId}, {PowerLoomHost.Vault}, 'Migration calls flow', {Definition}::jsonb)");
        await db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, status) VALUES ({ExecutionId}, {FlowId}, 1, {Definition}::jsonb, {PowerLoomHost.Vault}, 'task', 'running')");

        db.LocalItems.AddRange(
            NodeTask("XT-MIG-PLAN", "plan", ItemStatus.Open, """{"approval":"ask","createTasks":["research"],"nextStep":"flow"}"""),
            NodeTask("XT-MIG-BUILD", "build", ItemStatus.InProgress, """{"approval":"auto","createTasks":["planning"],"nextStep":"flow"}"""),
            NodeTask("XT-MIG-REVIEW", "review", ItemStatus.Blocked, """{"approval":"ask","createTasks":["implement"],"nextStep":"agent"}"""),
            NodeTask("XT-MIG-DONE", "plan", ItemStatus.Done, """{"approval":"ask","createTasks":["research"],"nextStep":"flow"}"""),
            PlainTask("XT-MIG-PLAIN", """{"runConfig":{"approval":"ask","createTasks":["planning"],"nextStep":"agent"}}"""),
            PlainTask("XT-MIG-AGENT", "{}"));
        await db.SaveChangesAsync();
    }

    private static LocalItem NodeTask(string id, string node, ItemStatus status, string runConfig)
    {
        var data = $$"""{"flowExecutionId":"{{ExecutionId}}","flowNodeId":"{{node}}","key":"{{ExecutionId}}:{{node}}","runConfig":{{runConfig}}}""";

        return new LocalItem { Id = id, Kind = "planning", Vault = PowerLoomHost.Vault, Title = id, Status = status, Assignee = "agent:planner", Body = "", Data = data, HeldBy = "[]" };
    }

    private static LocalItem PlainTask(string id, string data)
    {
        return new LocalItem { Id = id, Kind = "planning", Vault = PowerLoomHost.Vault, Title = id, Status = ItemStatus.Open, Assignee = "agent:planner", Body = "", Data = data, HeldBy = "[]" };
    }

    private static Task<(string CreateTasks, string MustHandOff, bool HasNextStep)> ConfigAsync(PowerLoomDbContext db, string node) => ConfigOfAsync(db, $"XT-MIG-{node.ToUpperInvariant()}");

    private static async Task<(string CreateTasks, string MustHandOff, bool HasNextStep)> ConfigOfAsync(PowerLoomDbContext db, string id)
    {
        var createTasks = await TextAsync(db, KindsSql(id, "createTasks"));
        var mustHandOff = await TextAsync(db, KindsSql(id, "mustHandOff"));
        var hasNextStep = await TextAsync(db, $"SELECT (data -> 'runConfig' ->> 'nextStep' IS NOT NULL)::text AS \"Value\" FROM local_item WHERE id = '{id}'");

        return (createTasks, mustHandOff, hasNextStep == "true");
    }

    private static string KindsSql(string id, string field) => $"SELECT COALESCE(string_agg(called.call, ',' ORDER BY called.position), '') AS \"Value\" FROM local_item LEFT JOIN LATERAL jsonb_array_elements_text(data -> 'runConfig' -> '{field}') WITH ORDINALITY AS called(call, position) ON true WHERE local_item.id = '{id}'";

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(WithoutFormatting(operation.Sql));
    }

    // ExecuteSqlRaw formats its text, and the migration's SQL holds JSON braces.
    private static string WithoutFormatting(string sql) => sql.Replace("{", "{{").Replace("}", "}}");

    private static Task<string> TextAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<string>(sql).SingleAsync();
}
