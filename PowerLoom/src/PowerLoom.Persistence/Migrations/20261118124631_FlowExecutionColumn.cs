using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FlowExecutionColumn : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "flow_execution_id",
                table: "local_item",
                type: "text",
                nullable: true);

            // The execution an item belongs to moves out of data: the tasks keep their key's value, a finding takes its parent task's
            // (it belongs to the execution it was reported in), then the key leaves data (one fact, one place).
            migrationBuilder.Sql("update local_item set flow_execution_id = data->>'flowExecutionId' where coalesce(data->>'flowExecutionId', '') <> ''");
            migrationBuilder.Sql("""
                update local_item finding set flow_execution_id = parent.flow_execution_id
                from local_item parent
                where finding.kind = 'finding' and finding.flow_execution_id is null and parent.id = finding.parent_id and parent.flow_execution_id is not null
                """);
            migrationBuilder.Sql("update local_item set data = data - 'flowExecutionId' where data ? 'flowExecutionId'");

            migrationBuilder.CreateIndex(
                name: "local_item_flow_execution_idx",
                table: "local_item",
                column: "flow_execution_id",
                filter: "flow_execution_id is not null");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "local_item_flow_execution_idx",
                table: "local_item");

            // Findings had no key before this migration: they go back without one.
            migrationBuilder.Sql("update local_item set data = coalesce(data, '{}'::jsonb) || jsonb_build_object('flowExecutionId', flow_execution_id) where flow_execution_id is not null and kind <> 'finding'");

            migrationBuilder.DropColumn(
                name: "flow_execution_id",
                table: "local_item");
        }
    }
}
