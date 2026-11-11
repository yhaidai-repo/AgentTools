using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FlowExecutionRerun : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A flow execution's status changes (a re-run takes it back to running) are recorded like an item's. IF NOT EXISTS: a
            // value can't be dropped from a PostgreSQL enum, so a database rewound to an earlier migration still has it.
            migrationBuilder.Sql("ALTER TYPE entity_kind ADD VALUE IF NOT EXISTS 'flow-execution';");

            migrationBuilder.AddColumn<string>(
                name: "started_over_from",
                table: "flow_execution",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "flow_execution_started_over_from_idx",
                table: "flow_execution",
                column: "started_over_from",
                filter: "(started_over_from IS NOT NULL)");

            migrationBuilder.AddForeignKey(
                name: "flow_execution_started_over_from_flow_execution_id_fk",
                table: "flow_execution",
                column: "started_over_from",
                principalTable: "flow_execution",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "flow_execution_started_over_from_flow_execution_id_fk",
                table: "flow_execution");

            migrationBuilder.DropIndex(
                name: "flow_execution_started_over_from_idx",
                table: "flow_execution");

            migrationBuilder.DropColumn(
                name: "started_over_from",
                table: "flow_execution");

            // A PostgreSQL enum value can't be dropped; rows of kind flow-execution would have to go first.
        }
    }
}
