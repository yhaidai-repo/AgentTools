using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ScheduledFlowExecutions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "flow_id",
                table: "task_schedule",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "schedule_id",
                table: "flow_execution",
                type: "integer",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "flow_execution_schedule_idx",
                table: "flow_execution",
                column: "schedule_id",
                filter: "(schedule_id IS NOT NULL)");

            migrationBuilder.AddForeignKey(
                name: "flow_execution_schedule_id_task_schedule_id_fk",
                table: "flow_execution",
                column: "schedule_id",
                principalTable: "task_schedule",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "task_schedule_flow_id_flow_id_fk",
                table: "task_schedule",
                column: "flow_id",
                principalTable: "flow",
                principalColumn: "id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "flow_execution_schedule_id_task_schedule_id_fk",
                table: "flow_execution");

            migrationBuilder.DropForeignKey(
                name: "task_schedule_flow_id_flow_id_fk",
                table: "task_schedule");

            migrationBuilder.DropIndex(
                name: "flow_execution_schedule_idx",
                table: "flow_execution");

            migrationBuilder.DropColumn(
                name: "flow_id",
                table: "task_schedule");

            migrationBuilder.DropColumn(
                name: "schedule_id",
                table: "flow_execution");
        }
    }
}
