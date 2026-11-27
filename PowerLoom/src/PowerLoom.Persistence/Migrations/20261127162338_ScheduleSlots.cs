using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ScheduleSlots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "schedule_save",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.SerialColumn),
                    vault = table.Column<string>(type: "text", nullable: false),
                    saved_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    actor = table.Column<string>(type: "text", nullable: false),
                    run_id = table.Column<long>(type: "bigint", nullable: true),
                    ratios = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("schedule_save_pkey", x => x.id);
                    table.ForeignKey(
                        name: "schedule_save_run_id_agent_run_id_fk",
                        column: x => x.run_id,
                        principalTable: "agent_run",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "schedule_save_vault_vault_name_fk",
                        column: x => x.vault,
                        principalTable: "vault",
                        principalColumn: "name",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "schedule_slot",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.SerialColumn),
                    vault = table.Column<string>(type: "text", nullable: false),
                    pbi_id = table.Column<int>(type: "integer", nullable: true),
                    task_id = table.Column<string>(type: "text", nullable: true),
                    stage = table.Column<string>(type: "text", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    starts_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    bound_starts_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    bound_ends_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    locked = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    saved_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("schedule_slot_pkey", x => x.id);
                    table.CheckConstraint("schedule_slot_item_ck", "(pbi_id is null) <> (task_id is null)");
                    table.CheckConstraint("schedule_slot_kind_ck", "kind in ('agent', 'user')");
                    table.ForeignKey(
                        name: "schedule_slot_pbi_id_work_item_ado_id_fk",
                        column: x => x.pbi_id,
                        principalTable: "work_item",
                        principalColumn: "ado_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "schedule_slot_task_id_local_item_id_fk",
                        column: x => x.task_id,
                        principalTable: "local_item",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "schedule_slot_vault_vault_name_fk",
                        column: x => x.vault,
                        principalTable: "vault",
                        principalColumn: "name",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "schedule_save_vault_idx",
                table: "schedule_save",
                columns: new[] { "vault", "saved_at" });

            migrationBuilder.CreateIndex(
                name: "schedule_slot_pbi_idx",
                table: "schedule_slot",
                column: "pbi_id");

            migrationBuilder.CreateIndex(
                name: "schedule_slot_task_idx",
                table: "schedule_slot",
                column: "task_id");

            migrationBuilder.CreateIndex(
                name: "schedule_slot_vault_idx",
                table: "schedule_slot",
                column: "vault");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "schedule_save");

            migrationBuilder.DropTable(
                name: "schedule_slot");
        }
    }
}
