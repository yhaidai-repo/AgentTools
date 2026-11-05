using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TaskAttachments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<int>(
                name: "pbi_id",
                table: "attachment",
                type: "integer",
                nullable: true,
                oldClrType: typeof(int),
                oldType: "integer");

            migrationBuilder.CreateIndex(
                name: "attachment_item_idx",
                table: "attachment",
                column: "item_id");

            migrationBuilder.AddCheckConstraint(
                name: "attachment_owner_ck",
                table: "attachment",
                sql: "pbi_id IS NOT NULL OR item_id IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "attachment_item_idx",
                table: "attachment");

            migrationBuilder.DropCheckConstraint(
                name: "attachment_owner_ck",
                table: "attachment");

            migrationBuilder.Sql("DELETE FROM attachment WHERE pbi_id IS NULL;");

            migrationBuilder.AlterColumn<int>(
                name: "pbi_id",
                table: "attachment",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);
        }
    }
}
