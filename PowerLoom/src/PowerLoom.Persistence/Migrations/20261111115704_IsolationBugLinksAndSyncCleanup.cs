using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PowerLoom.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class IsolationBugLinksAndSyncCleanup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "claimed_at",
                table: "flow_trigger_event",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "pr_id",
                table: "bug",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "reported_run_id",
                table: "bug",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "reported_task_id",
                table: "bug",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "bug_pr_idx",
                table: "bug",
                column: "pr_id");

            migrationBuilder.CreateIndex(
                name: "bug_reported_run_idx",
                table: "bug",
                column: "reported_run_id");

            migrationBuilder.CreateIndex(
                name: "bug_reported_task_idx",
                table: "bug",
                column: "reported_task_id");

            migrationBuilder.AddForeignKey(
                name: "bug_pr_id_pull_request_id_fk",
                table: "bug",
                column: "pr_id",
                principalTable: "pull_request",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "bug_reported_run_id_agent_run_id_fk",
                table: "bug",
                column: "reported_run_id",
                principalTable: "agent_run",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "bug_reported_task_id_local_item_id_fk",
                table: "bug",
                column: "reported_task_id",
                principalTable: "local_item",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            // A vault that already ran its pull request sync on Flow keeps raising `pr.newComment` for the comments since its last check; every
            // other vault (Management, the default) would raise the comments of the past at its first check, so the first check only counts
            // them as seen (PullRequestSync). The marker says a vault is not to be seeded, and is written before the handler keys go.
            migrationBuilder.Sql(@"
                INSERT INTO config (key, value)
                SELECT replace(key, ':syncHandler:pr', ':prCommentsSeeded'), 'true'::jsonb FROM config
                WHERE key LIKE 'vault:%:syncHandler:pr' AND value = '""flow""'::jsonb
                ON CONFLICT (key) DO NOTHING;");

            // The per-vault "Handled by" setting is gone (user decision 2026-11-11): events are always published, and no sync makes
            // an agent task. Its keys go, and so do the seed flag of `ado.newTask`, which is folded into `ado.newPbi`.
            migrationBuilder.Sql("DELETE FROM config WHERE key LIKE 'vault:%:syncHandler:%' OR key LIKE 'vault:%:newTaskTriggerSeeded';");

            // A flow saved with `ado.newTask` listens to `ado.newPbi` now, which fires once per PBI as it comes into scope, a new assigned
            // ADO Task included. The Tasks `ado.newTask` had only seen are forgotten; its events that started executions stay as history.
            migrationBuilder.Sql("UPDATE flow SET \"trigger\" = 'ado.newPbi' WHERE \"trigger\" = 'ado.newTask';");
            migrationBuilder.Sql("DELETE FROM flow_trigger_event WHERE \"trigger\" = 'ado.newTask' AND outcome = 'seeded';");

            // An `ado.newTask` event still waiting to run (pending, or failed or partial and due a retry) is not lost: the PBI it names gets
            // an `ado.newPbi` to run, one per PBI. A PBI whose `ado.newPbi` is only seeded has that row made pending (it carries the waiting
            // event's payload); one that has none gets the waiting event, renamed. A PBI that fired already (started, pending) keeps what
            // it has, and the rest of the waiting events are dropped.
            migrationBuilder.Sql(@"
                UPDATE flow_trigger_event AS seeded
                SET outcome = 'pending', payload = waiting.payload, detail = NULL
                FROM (
                    SELECT DISTINCT ON (vault, payload ->> 'pbiId') vault, payload ->> 'pbiId' AS pbi, payload
                    FROM flow_trigger_event
                    WHERE ""trigger"" = 'ado.newTask' AND outcome IN ('pending', 'failed', 'partial') AND payload ->> 'pbiId' IS NOT NULL
                    ORDER BY vault, payload ->> 'pbiId', id) AS waiting
                WHERE seeded.vault = waiting.vault AND seeded.""trigger"" = 'ado.newPbi' AND seeded.subject_key = waiting.pbi AND seeded.outcome = 'seeded';

                UPDATE flow_trigger_event AS ev
                SET ""trigger"" = 'ado.newPbi', subject_key = ev.payload ->> 'pbiId'
                WHERE ev.id IN (
                    SELECT min(waiting.id) FROM flow_trigger_event waiting
                    WHERE waiting.""trigger"" = 'ado.newTask' AND waiting.outcome IN ('pending', 'failed', 'partial') AND waiting.payload ->> 'pbiId' IS NOT NULL
                    GROUP BY waiting.vault, waiting.payload ->> 'pbiId')
                  AND NOT EXISTS (SELECT 1 FROM flow_trigger_event other WHERE other.vault = ev.vault AND other.""trigger"" = 'ado.newPbi' AND other.subject_key = ev.payload ->> 'pbiId');

                DELETE FROM flow_trigger_event WHERE ""trigger"" = 'ado.newTask' AND outcome IN ('pending', 'failed', 'partial');");

            // Bugs no sync handed over yet, and bugs reopened since they were handed over, would fire `ado.newBug` for history at the first sync
            // after the deploy: they count as handed over at the appearance they have (not the ones a flow execution handles, nor closed ones).
            migrationBuilder.Sql(@"
                UPDATE bug
                SET handled_kind = coalesce(bug.handled_kind, 'batch'), handled_batch = coalesce(bug.handled_batch, 'before-isolation'), handled_at = coalesce(bug.handled_at, now()), handled_appearance = bug.appearance
                FROM work_item
                WHERE work_item.ado_id = bug.work_item_id AND work_item.pipeline_status <> 'closed'
                  AND (bug.handled_kind IS NULL OR (bug.handled_kind <> 'execution' AND bug.handled_appearance < bug.appearance));");

            // A bug report is the same report within a day (BugIdentity): receipts say when they were made.
            migrationBuilder.Sql("ALTER TABLE bug_report_receipt ADD COLUMN IF NOT EXISTS created_at timestamp with time zone NOT NULL DEFAULT now();");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The deleted settings, the folded flows and events and the bugs counted as handed over are not restored.
            migrationBuilder.DropForeignKey(
                name: "bug_pr_id_pull_request_id_fk",
                table: "bug");

            migrationBuilder.DropForeignKey(
                name: "bug_reported_run_id_agent_run_id_fk",
                table: "bug");

            migrationBuilder.DropForeignKey(
                name: "bug_reported_task_id_local_item_id_fk",
                table: "bug");

            migrationBuilder.DropIndex(
                name: "bug_pr_idx",
                table: "bug");

            migrationBuilder.DropIndex(
                name: "bug_reported_run_idx",
                table: "bug");

            migrationBuilder.DropIndex(
                name: "bug_reported_task_idx",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "claimed_at",
                table: "flow_trigger_event");

            migrationBuilder.DropColumn(
                name: "pr_id",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "reported_run_id",
                table: "bug");

            migrationBuilder.DropColumn(
                name: "reported_task_id",
                table: "bug");
        }
    }
}
