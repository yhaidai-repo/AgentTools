using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OneActiveFlowExecution : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "waiting_for",
                table: "flow_trigger_event",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "waiting_since",
                table: "flow_trigger_event",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "target_item_id",
                table: "flow_execution",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "target_pbi_id",
                table: "flow_execution",
                type: "integer",
                nullable: true);

            // Every execution holds its target: an old PBI execution its own PBI, a task execution its task and the task's PBI.
            migrationBuilder.Sql("""
                UPDATE flow_execution AS execution
                SET target_pbi_id = coalesce(execution.pbi_id, (SELECT item.pbi_id FROM local_item AS item WHERE item.id = execution.item_id)),
                    target_item_id = execution.item_id;
                """);

            // Executions already active side by side on one PBI or task from before the rule (user, 2026-11-12): the oldest holds it, the
            // others run on as they are without holding it, so the indexes can be built and no execution is changed.
            migrationBuilder.Sql("""
                UPDATE flow_execution SET target_pbi_id = NULL
                WHERE id IN (
                    SELECT id FROM (
                        SELECT id, row_number() OVER (PARTITION BY target_pbi_id ORDER BY started_at, substring(id from '[0-9]+$')::bigint, id) AS place
                        FROM flow_execution
                        WHERE target_pbi_id IS NOT NULL AND status NOT IN ('done', 'failed', 'cancelled')
                    ) AS active
                    WHERE place > 1);
                """);

            migrationBuilder.Sql("""
                UPDATE flow_execution SET target_item_id = NULL
                WHERE id IN (
                    SELECT id FROM (
                        SELECT id, row_number() OVER (PARTITION BY target_item_id ORDER BY started_at, substring(id from '[0-9]+$')::bigint, id) AS place
                        FROM flow_execution
                        WHERE target_item_id IS NOT NULL AND status NOT IN ('done', 'failed', 'cancelled')
                    ) AS active
                    WHERE place > 1);
                """);

            migrationBuilder.CreateIndex(
                name: "flow_trigger_event_waiting_idx",
                table: "flow_trigger_event",
                column: "waiting_since",
                filter: "(outcome = 'waiting'::text)");

            migrationBuilder.CreateIndex(
                name: "flow_execution_active_item_uidx",
                table: "flow_execution",
                column: "target_item_id",
                unique: true,
                filter: "((target_item_id IS NOT NULL) AND (status <> ALL (ARRAY['done'::text, 'failed'::text, 'cancelled'::text])))");

            migrationBuilder.CreateIndex(
                name: "flow_execution_active_pbi_uidx",
                table: "flow_execution",
                column: "target_pbi_id",
                unique: true,
                filter: "((target_pbi_id IS NOT NULL) AND (status <> ALL (ARRAY['done'::text, 'failed'::text, 'cancelled'::text])))");

            migrationBuilder.AddForeignKey(
                name: "flow_trigger_event_waiting_for_flow_execution_id_fk",
                table: "flow_trigger_event",
                column: "waiting_for",
                principalTable: "flow_execution",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The code before this migration knows no waiting events; pending ones are resumed by its sweep.
            migrationBuilder.Sql("UPDATE flow_trigger_event SET outcome = 'pending' WHERE outcome = 'waiting';");

            migrationBuilder.DropForeignKey(
                name: "flow_trigger_event_waiting_for_flow_execution_id_fk",
                table: "flow_trigger_event");

            migrationBuilder.DropIndex(
                name: "flow_trigger_event_waiting_idx",
                table: "flow_trigger_event");

            migrationBuilder.DropIndex(
                name: "flow_execution_active_item_uidx",
                table: "flow_execution");

            migrationBuilder.DropIndex(
                name: "flow_execution_active_pbi_uidx",
                table: "flow_execution");

            migrationBuilder.DropColumn(
                name: "waiting_for",
                table: "flow_trigger_event");

            migrationBuilder.DropColumn(
                name: "waiting_since",
                table: "flow_trigger_event");

            migrationBuilder.DropColumn(
                name: "target_item_id",
                table: "flow_execution");

            migrationBuilder.DropColumn(
                name: "target_pbi_id",
                table: "flow_execution");
        }
    }
}
