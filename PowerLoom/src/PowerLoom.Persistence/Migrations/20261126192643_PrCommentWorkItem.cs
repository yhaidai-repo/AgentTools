using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PrCommentWorkItem : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "fix_task_work_item",
                columns: table => new
                {
                    task_id = table.Column<string>(type: "text", nullable: false),
                    work_item_id = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("fix_task_work_item_pkey", x => new { x.task_id, x.work_item_id });
                    table.ForeignKey(
                        name: "fix_task_work_item_task_id_local_item_id_fk",
                        column: x => x.task_id,
                        principalTable: "local_item",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fix_task_work_item_work_item_id_work_item_ado_id_fk",
                        column: x => x.work_item_id,
                        principalTable: "work_item",
                        principalColumn: "ado_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "pr_comment_work_item",
                columns: table => new
                {
                    pr_id = table.Column<int>(type: "integer", nullable: false),
                    thread_id = table.Column<int>(type: "integer", nullable: false),
                    comment_id = table.Column<int>(type: "integer", nullable: false),
                    work_item_id = table.Column<int>(type: "integer", nullable: false),
                    pbi_id = table.Column<int>(type: "integer", nullable: false),
                    gives_parent = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pr_comment_work_item_pkey", x => new { x.pr_id, x.thread_id, x.comment_id, x.work_item_id });
                    table.ForeignKey(
                        name: "pr_comment_work_item_pbi_id_work_item_ado_id_fk",
                        column: x => x.pbi_id,
                        principalTable: "work_item",
                        principalColumn: "ado_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "pr_comment_work_item_pr_id_pull_request_id_fk",
                        column: x => x.pr_id,
                        principalTable: "pull_request",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "pr_comment_work_item_work_item_id_work_item_ado_id_fk",
                        column: x => x.work_item_id,
                        principalTable: "work_item",
                        principalColumn: "ado_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "pr_refused_work_item",
                columns: table => new
                {
                    pr_id = table.Column<int>(type: "integer", nullable: false),
                    work_item_id = table.Column<int>(type: "integer", nullable: false),
                    is_any_mention = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pr_refused_work_item_pkey", x => new { x.pr_id, x.work_item_id });
                    table.ForeignKey(
                        name: "pr_refused_work_item_pr_id_pull_request_id_fk",
                        column: x => x.pr_id,
                        principalTable: "pull_request",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "fix_task_work_item_item_idx",
                table: "fix_task_work_item",
                column: "work_item_id");

            migrationBuilder.CreateIndex(
                name: "pr_comment_work_item_item_idx",
                table: "pr_comment_work_item",
                column: "work_item_id");

            migrationBuilder.CreateIndex(
                name: "pr_comment_work_item_pbi_idx",
                table: "pr_comment_work_item",
                column: "pbi_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "fix_task_work_item");

            migrationBuilder.DropTable(
                name: "pr_comment_work_item");

            migrationBuilder.DropTable(
                name: "pr_refused_work_item");
        }
    }
}
