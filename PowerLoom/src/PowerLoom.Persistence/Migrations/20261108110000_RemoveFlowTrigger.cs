using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    // A flow has no trigger node (user decision 2026-11-08; PowerLoom Flow item Q): an execution starts from a task, a
    // schedule or another agent's create_task. Up takes the trigger node, and the edges from it, out of the saved
    // definitions and out of every execution's stored definition, then drops the always-null `flow.trigger` column.
    // Down puts the column back and gives each definition a trigger node again, joined to every node nothing leads into
    // (the nodes that started with the execution); a node that only optional edges lead into stays unjoined.
    /// <inheritdoc />
    public partial class RemoveFlowTrigger : Migration
    {
        private static readonly string[] DefinitionTables = ["flow", "flow_execution"];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach (var table in DefinitionTables)
                migrationBuilder.Sql(WithoutTrigger(table));

            migrationBuilder.DropColumn(
                name: "trigger",
                table: "flow");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "trigger",
                table: "flow",
                type: "jsonb",
                nullable: true);

            foreach (var table in DefinitionTables)
                migrationBuilder.Sql(WithTrigger(table));
        }

        private const string HasTriggerNode = """jsonb_path_exists(definition, '$.nodes[*] ? (@.type == "trigger")')""";

        private const string TriggerNodeIds = "SELECT trigger_node ->> 'id' FROM jsonb_array_elements(definition -> 'nodes') AS trigger_node WHERE trigger_node ->> 'type' = 'trigger'";

        private static string WithoutTrigger(string table) => $$$"""
            UPDATE {{{table}}}
            SET definition = jsonb_set(
                jsonb_set(
                    definition,
                    '{nodes}',
                    COALESCE((
                        SELECT jsonb_agg(node ORDER BY ordinal)
                        FROM jsonb_array_elements(definition -> 'nodes') WITH ORDINALITY AS nodes(node, ordinal)
                        WHERE node ->> 'type' <> 'trigger'), '[]'::jsonb)),
                '{edges}',
                COALESCE((
                    SELECT jsonb_agg(edge ORDER BY ordinal)
                    FROM jsonb_array_elements(definition -> 'edges') WITH ORDINALITY AS edges(edge, ordinal)
                    WHERE edge ->> 'from' NOT IN ({{{TriggerNodeIds}}}) AND edge ->> 'to' NOT IN ({{{TriggerNodeIds}}})), '[]'::jsonb))
            WHERE {{{HasTriggerNode}}};
            """;

        private static string WithTrigger(string table) => $$$"""
            UPDATE {{{table}}}
            SET definition = jsonb_set(
                jsonb_set(
                    definition,
                    '{nodes}',
                    '[{"id": "trigger", "type": "trigger", "position": {"x": 40, "y": 160}}]'::jsonb || (definition -> 'nodes')),
                '{edges}',
                COALESCE((
                    SELECT jsonb_agg(jsonb_build_object('id', 'trigger-' || (node ->> 'id'), 'from', 'trigger', 'to', node ->> 'id', 'kind', 'required'))
                    FROM jsonb_array_elements(definition -> 'nodes') AS node
                    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(definition -> 'edges') AS edge WHERE edge ->> 'to' = node ->> 'id')), '[]'::jsonb) || (definition -> 'edges'))
            WHERE NOT {{{HasTriggerNode}}};
            """;
    }
}
