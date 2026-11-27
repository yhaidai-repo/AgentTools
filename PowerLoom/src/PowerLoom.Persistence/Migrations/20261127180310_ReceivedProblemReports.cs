using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReceivedProblemReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "received_problem_report",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    message_id = table.Column<string>(type: "text", nullable: false),
                    sender = table.Column<string>(type: "text", nullable: false),
                    subject = table.Column<string>(type: "text", nullable: false),
                    received_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    reason = table.Column<string>(type: "text", nullable: true),
                    report_json = table.Column<string>(type: "jsonb", nullable: true),
                    task_id = table.Column<string>(type: "text", nullable: true),
                    proposal = table.Column<string>(type: "jsonb", nullable: true),
                    reply_text = table.Column<string>(type: "text", nullable: true),
                    record_ref = table.Column<string>(type: "text", nullable: true),
                    replied_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("received_problem_report_pkey", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "received_problem_report_file",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    report_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    media_type = table.Column<string>(type: "text", nullable: false),
                    content = table.Column<byte[]>(type: "bytea", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("received_problem_report_file_pkey", x => x.id);
                    table.ForeignKey(
                        name: "received_problem_report_file_report_id_fk",
                        column: x => x.report_id,
                        principalTable: "received_problem_report",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "received_problem_report_message_id_key",
                table: "received_problem_report",
                column: "message_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "received_problem_report_file_report_id_idx",
                table: "received_problem_report_file",
                column: "report_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "received_problem_report_file");

            migrationBuilder.DropTable(
                name: "received_problem_report");
        }
    }
}
