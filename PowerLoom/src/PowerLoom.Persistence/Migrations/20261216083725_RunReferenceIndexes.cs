using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RunReferenceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "status_history_run_idx",
                table: "status_history",
                column: "run_id",
                filter: "run_id is not null");

            migrationBuilder.CreateIndex(
                name: "local_item_created_by_run_idx",
                table: "local_item",
                column: "created_by_run",
                filter: "created_by_run is not null");

            migrationBuilder.CreateIndex(
                name: "agent_run_continues_idx",
                table: "agent_run",
                column: "continues_run_id",
                filter: "continues_run_id is not null");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "status_history_run_idx",
                table: "status_history");

            migrationBuilder.DropIndex(
                name: "local_item_created_by_run_idx",
                table: "local_item");

            migrationBuilder.DropIndex(
                name: "agent_run_continues_idx",
                table: "agent_run");
        }
    }
}
