using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    // Sync triggers (user decision 2026-11-09; PowerLoom Flow item Z): a flow may name the sync event that starts it (`flow.trigger`,
    // text, re-added after item Q dropped the always-null jsonb one) and holds its own approval mode (`flow.approval`, ask or auto,
    // for every execution); `flow_trigger_event` records each event once per vault, trigger and subject with its outcome, and the
    // executions it started carry its id (`flow_execution.trigger_event_id`); a bug counts its appearances (`bug.appearance`: first
    // seen, then each reopening) and records how it was handed over once (`bug.handled_*`).
    /// <inheritdoc />
    public partial class FlowSyncTriggers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "trigger_event_id",
                table: "flow_execution",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "approval",
                table: "flow",
                type: "text",
                nullable: false,
                defaultValue: "ask");

            // A flow that saved an approval in its definition keeps it as the flow's own mode.
            migrationBuilder.Sql("UPDATE flow SET approval = definition ->> 'approval' WHERE definition ->> 'approval' IN ('ask', 'auto');");

            migrationBuilder.AddColumn<string>(
                name: "trigger",
                table: "flow",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "appearance",
                table: "bug",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<int>(
                name: "handled_appearance",
                table: "bug",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "handled_at",
                table: "bug",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "handled_batch",
                table: "bug",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "handled_execution_id",
                table: "bug",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "handled_kind",
                table: "bug",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "flow_trigger_event",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.SerialColumn),
                    vault = table.Column<string>(type: "text", nullable: false),
                    trigger = table.Column<string>(type: "text", nullable: false),
                    subject_key = table.Column<string>(type: "text", nullable: false),
                    payload = table.Column<string>(type: "jsonb", nullable: false),
                    outcome = table.Column<string>(type: "text", nullable: false),
                    detail = table.Column<string>(type: "text", nullable: true),
                    raised_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("flow_trigger_event_pkey", x => x.id);
                    table.ForeignKey(
                        name: "flow_trigger_event_vault_vault_name_fk",
                        column: x => x.vault,
                        principalTable: "vault",
                        principalColumn: "name");
                });

            migrationBuilder.CreateIndex(
                name: "flow_execution_trigger_event_idx",
                table: "flow_execution",
                column: "trigger_event_id",
                filter: "(trigger_event_id IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "flow_vault_trigger_idx",
                table: "flow",
                columns: new[] { "vault", "trigger" },
                filter: "(trigger IS NOT NULL)");

            migrationBuilder.CreateIndex(
                name: "flow_trigger_event_subject_key",
                table: "flow_trigger_event",
                columns: new[] { "vault", "trigger", "subject_key" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "bug_handled_execution_id_flow_execution_id_fk",
                table: "bug",
                column: "handled_execution_id",
                principalTable: "flow_execution",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "flow_execution_trigger_event_id_flow_trigger_event_id_fk",
                table: "flow_execution",
                column: "trigger_event_id",
                principalTable: "flow_trigger_event",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            // The bugs there are were handled the way they were (prepared or not): none is handed over again at the first sync.
            migrationBuilder.Sql("UPDATE bug SET handled_kind = 'batch', handled_appearance = 1, handled_at = now() WHERE work_item_id IN (SELECT ado_id FROM work_item WHERE pipeline_status NOT IN ('new', 'stale'));");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "bug_handled_execution_id_flow_execution_id_fk",
                table: "bug");

            migrationBuilder.DropForeignKey(
                name: "flow_execution_trigger_event_id_flow_trigger_event_id_fk",
                table: "flow_execution");

            migrationBuilder.DropTable(
                name: "flow_trigger_event");

            migrationBuilder.DropIndex(
                name: "flow_execution_trigger_event_idx",
                table: "flow_execution");

            migrationBuilder.DropIndex(
                name: "flow_vault_trigger_idx",
                table: "flow");

            migrationBuilder.DropColumn(
                name: "trigger_event_id",
                table: "flow_execution");

            migrationBuilder.DropColumn(
                name: "approval",
                table: "flow");

            migrationBuilder.DropColumn(
                name: "trigger",
                table: "flow");

            migrationBuilder.DropColumn(
                name: "appearance",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "handled_appearance",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "handled_at",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "handled_batch",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "handled_execution_id",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "handled_kind",
                table: "bug");
        }
    }
}
