using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TaskPriority : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<short>(
                name: "priority",
                table: "local_item",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "local_item_priority_ck",
                table: "local_item",
                sql: "priority >= 1 AND priority <= 5");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "local_item_priority_ck",
                table: "local_item");

            migrationBuilder.DropColumn(
                name: "priority",
                table: "local_item");
        }
    }
}
