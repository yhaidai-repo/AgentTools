using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// The database is at the latest migration (no trigger column), so each test stores definitions the old way with SQL, runs
// the migration's SQL steps (Up, or Down for the way back) and reads the definitions. The transaction is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class RemoveFlowTriggerMigrationTests(PowerLoomHost host)
{
    private const string FlowId = "FL-MIG-TRIGGER";
    private const string ExecutionId = "FX-MIG-TRIGGER";

    private const string WithTrigger = """
        {"nodes": [{"id": "trigger", "type": "trigger", "position": {"x": 40, "y": 160}},
                   {"id": "plan", "type": "agent", "agent": "planner", "kind": "planning", "title": "Plan", "position": {"x": 320, "y": 80}},
                   {"id": "build", "type": "agent", "agent": "builder", "kind": "implementation", "title": "Build", "position": {"x": 600, "y": 80}},
                   {"id": "review", "type": "agent", "agent": "builder", "kind": "review", "title": "Review", "position": {"x": 880, "y": 80}}],
         "edges": [{"id": "e1", "from": "trigger", "to": "plan", "kind": "required"},
                   {"id": "e2", "from": "plan", "to": "build", "kind": "required"},
                   {"id": "e3", "from": "build", "to": "review", "kind": "optional"}],
         "approval": "auto"}
        """;

    private const string WithoutTrigger = """
        {"nodes": [{"id": "plan", "type": "agent", "agent": "planner", "kind": "planning", "title": "Plan", "position": {"x": 320, "y": 80}},
                   {"id": "build", "type": "agent", "agent": "builder", "kind": "implementation", "title": "Build", "position": {"x": 600, "y": 80}}],
         "edges": [{"id": "e2", "from": "plan", "to": "build", "kind": "required"}]}
        """;

    [Fact]
    public async Task Up_takes_the_trigger_node_and_its_edges_out_of_a_saved_flow_and_keeps_the_rest_in_order()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithTrigger);
        await RunSqlAsync(db, new RemoveFlowTrigger().UpOperations);

        Assert.Equal("plan,build,review", await TextAsync(db, NodeIdsSql("flow", FlowId)));
        Assert.Equal("e2,e3", await TextAsync(db, EdgeIdsSql("flow", FlowId)));
        Assert.Equal("auto", await TextAsync(db, $"SELECT definition ->> 'approval' AS \"Value\" FROM flow WHERE id = '{FlowId}'"));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_takes_the_trigger_node_out_of_an_executions_stored_definition_too()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithTrigger);
        await StoreExecutionAsync(db, WithTrigger);
        await RunSqlAsync(db, new RemoveFlowTrigger().UpOperations);

        Assert.Equal("plan,build,review", await TextAsync(db, NodeIdsSql("flow_execution", ExecutionId)));
        Assert.Equal("e2,e3", await TextAsync(db, EdgeIdsSql("flow_execution", ExecutionId)));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Up_leaves_a_definition_without_a_trigger_as_it_is()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithoutTrigger);
        await StoreExecutionAsync(db, WithoutTrigger);
        await RunSqlAsync(db, new RemoveFlowTrigger().UpOperations);

        Assert.Equal("plan,build", await TextAsync(db, NodeIdsSql("flow", FlowId)));
        Assert.Equal("e2", await TextAsync(db, EdgeIdsSql("flow_execution", ExecutionId)));
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Down_gives_a_definition_its_trigger_back_joined_to_the_nodes_nothing_leads_into()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await StoreFlowAsync(db, WithoutTrigger);
        await StoreExecutionAsync(db, WithoutTrigger);
        await RunSqlAsync(db, new RemoveFlowTrigger().DownOperations);

        Assert.Equal("trigger,plan,build", await TextAsync(db, NodeIdsSql("flow", FlowId)));
        Assert.Equal("trigger>plan,plan>build", await TextAsync(db, EdgePairsSql("flow", FlowId)));
        Assert.Equal("trigger>plan,plan>build", await TextAsync(db, EdgePairsSql("flow_execution", ExecutionId)));
        await transaction.RollbackAsync();
    }

    private static string NodeIdsSql(string table, string id) => $"SELECT string_agg(node ->> 'id', ',' ORDER BY ordinal) AS \"Value\" FROM {table}, jsonb_array_elements(definition -> 'nodes') WITH ORDINALITY AS nodes(node, ordinal) WHERE {table}.id = '{id}'";

    private static string EdgeIdsSql(string table, string id) => $"SELECT string_agg(edge ->> 'id', ',' ORDER BY ordinal) AS \"Value\" FROM {table}, jsonb_array_elements(definition -> 'edges') WITH ORDINALITY AS edges(edge, ordinal) WHERE {table}.id = '{id}'";

    private static string EdgePairsSql(string table, string id) => $"SELECT string_agg((edge ->> 'from') || '>' || (edge ->> 'to'), ',' ORDER BY ordinal) AS \"Value\" FROM {table}, jsonb_array_elements(definition -> 'edges') WITH ORDINALITY AS edges(edge, ordinal) WHERE {table}.id = '{id}'";

    private static Task StoreFlowAsync(PowerLoomDbContext db, string definition)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition) VALUES ({FlowId}, {PowerLoomHost.Vault}, 'Migration trigger flow', {definition}::jsonb)");
    }

    private static Task StoreExecutionAsync(PowerLoomDbContext db, string definition)
    {
        return db.Database.ExecuteSqlAsync($"INSERT INTO flow_execution (id, flow_id, flow_version, definition, vault, target_kind, status) VALUES ({ExecutionId}, {FlowId}, 1, {definition}::jsonb, {PowerLoomHost.Vault}, 'task', 'done')");
    }

    private static async Task RunSqlAsync(PowerLoomDbContext db, IReadOnlyList<MigrationOperation> operations)
    {
        foreach (var operation in operations.OfType<SqlOperation>())
            await db.Database.ExecuteSqlRawAsync(WithoutFormatting(operation.Sql));
    }

    // ExecuteSqlRaw formats its text, and the migration's SQL holds JSON braces.
    private static string WithoutFormatting(string sql) => sql.Replace("{", "{{").Replace("}", "}}");

    private static Task<string> TextAsync(PowerLoomDbContext db, string sql) => db.Database.SqlQueryRaw<string>(sql).SingleAsync();
}
