using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class WorkItemWorkBaseBranch : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "work_base_branch",
                table: "work_item",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "work_base_at",
                table: "work_item",
                type: "timestamp with time zone",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "work_base_at",
                table: "work_item");

            migrationBuilder.DropColumn(
                name: "work_base_branch",
                table: "work_item");
        }
    }
}
