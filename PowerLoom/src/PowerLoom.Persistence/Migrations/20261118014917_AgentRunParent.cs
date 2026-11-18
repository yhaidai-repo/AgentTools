using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AgentRunParent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "parent_run_id",
                table: "agent_run",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "agent_run_parent_idx",
                table: "agent_run",
                column: "parent_run_id");

            migrationBuilder.AddForeignKey(
                name: "agent_run_parent_run_id_agent_run_id_fk",
                table: "agent_run",
                column: "parent_run_id",
                principalTable: "agent_run",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "agent_run_parent_run_id_agent_run_id_fk",
                table: "agent_run");

            migrationBuilder.DropIndex(
                name: "agent_run_parent_idx",
                table: "agent_run");

            migrationBuilder.DropColumn(
                name: "parent_run_id",
                table: "agent_run");
        }
    }
}
