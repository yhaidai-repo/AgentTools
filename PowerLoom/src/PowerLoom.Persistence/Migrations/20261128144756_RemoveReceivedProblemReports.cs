using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    // Receiving problem reports is configuration, not product code (user, 2026-11-28): a New mail flow and the user's own agent
    // do it. So the received reports, their files and the global setting that named their record project go. The data is not
    // kept: Down recreates both tables empty and restores no setting.
    public partial class RemoveReceivedProblemReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "received_problem_report_file");

            migrationBuilder.DropTable(
                name: "received_problem_report");

            migrationBuilder.Sql("delete from config where key = 'problemReportRecords';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "received_problem_report",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    approving_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()"),
                    dismissed_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    message_id = table.Column<string>(type: "text", nullable: false),
                    proposal = table.Column<string>(type: "jsonb", nullable: true),
                    reason = table.Column<string>(type: "text", nullable: true),
                    received_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    record_ref = table.Column<string>(type: "text", nullable: true),
                    replied_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    reply_sending_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    reply_skipped_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    reply_text = table.Column<string>(type: "text", nullable: true),
                    report_json = table.Column<string>(type: "jsonb", nullable: true),
                    sender = table.Column<string>(type: "text", nullable: false),
                    status = table.Column<string>(type: "text", nullable: false),
                    subject = table.Column<string>(type: "text", nullable: false),
                    task_id = table.Column<string>(type: "text", nullable: true)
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
                    content = table.Column<byte[]>(type: "bytea", nullable: false),
                    media_type = table.Column<string>(type: "text", nullable: false),
                    name = table.Column<string>(type: "text", nullable: false),
                    report_id = table.Column<Guid>(type: "uuid", nullable: false)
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
                name: "received_problem_report_sender_created_at_idx",
                table: "received_problem_report",
                columns: new[] { "sender", "created_at" },
                filter: "report_json is not null");

            migrationBuilder.CreateIndex(
                name: "received_problem_report_status_idx",
                table: "received_problem_report",
                column: "status");

            migrationBuilder.CreateIndex(
                name: "received_problem_report_file_report_id_idx",
                table: "received_problem_report_file",
                column: "report_id");
        }
    }
}
