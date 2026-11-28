using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReceivedProblemReportTimes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "approving_at",
                table: "received_problem_report",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "dismissed_at",
                table: "received_problem_report",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "reply_sending_at",
                table: "received_problem_report",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "reply_skipped_at",
                table: "received_problem_report",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "received_problem_report_sender_created_at_idx",
                table: "received_problem_report",
                columns: new[] { "sender", "created_at" },
                filter: "report_json is not null");

            migrationBuilder.CreateIndex(
                name: "received_problem_report_status_idx",
                table: "received_problem_report",
                column: "status");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "received_problem_report_sender_created_at_idx",
                table: "received_problem_report");

            migrationBuilder.DropIndex(
                name: "received_problem_report_status_idx",
                table: "received_problem_report");

            migrationBuilder.DropColumn(
                name: "approving_at",
                table: "received_problem_report");

            migrationBuilder.DropColumn(
                name: "dismissed_at",
                table: "received_problem_report");

            migrationBuilder.DropColumn(
                name: "reply_sending_at",
                table: "received_problem_report");

            migrationBuilder.DropColumn(
                name: "reply_skipped_at",
                table: "received_problem_report");
        }
    }
}
