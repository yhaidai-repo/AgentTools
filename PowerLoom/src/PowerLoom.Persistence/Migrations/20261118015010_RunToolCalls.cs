using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RunToolCalls : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "run_tool_call",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.SerialColumn),
                    vault = table.Column<string>(type: "text", nullable: false),
                    agent_id = table.Column<string>(type: "text", nullable: false),
                    run_id = table.Column<long>(type: "bigint", nullable: false),
                    tool = table.Column<string>(type: "text", nullable: false),
                    ok = table.Column<bool>(type: "boolean", nullable: false),
                    duration_ms = table.Column<int>(type: "integer", nullable: false),
                    error = table.Column<string>(type: "text", nullable: true),
                    called_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("run_tool_call_pkey", x => x.id);
                    table.ForeignKey(
                        name: "run_tool_call_vault_vault_name_fk",
                        column: x => x.vault,
                        principalTable: "vault",
                        principalColumn: "name");
                });

            migrationBuilder.CreateIndex(
                name: "run_tool_call_failed_tool_called_idx",
                table: "run_tool_call",
                columns: new[] { "tool", "called_at" },
                filter: "NOT ok");

            migrationBuilder.CreateIndex(
                name: "run_tool_call_run_idx",
                table: "run_tool_call",
                column: "run_id");

            migrationBuilder.CreateIndex(
                name: "run_tool_call_vault_called_idx",
                table: "run_tool_call",
                columns: new[] { "vault", "called_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "run_tool_call");
        }
    }
}
