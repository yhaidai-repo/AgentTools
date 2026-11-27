using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EstimateStages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "stages",
                table: "task_estimate",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "user_hours",
                table: "task_estimate",
                type: "numeric",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "stages",
                table: "pbi_estimate",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "user_hours",
                table: "pbi_estimate",
                type: "numeric",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "stages",
                table: "task_estimate");

            migrationBuilder.DropColumn(
                name: "user_hours",
                table: "task_estimate");

            migrationBuilder.DropColumn(
                name: "stages",
                table: "pbi_estimate");

            migrationBuilder.DropColumn(
                name: "user_hours",
                table: "pbi_estimate");
        }
    }
}
