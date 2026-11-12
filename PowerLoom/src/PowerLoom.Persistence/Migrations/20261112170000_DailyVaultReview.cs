using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// The vault review runs every day (user decision 2026-11-12), on every install, not only for vaults added from now on.
// Every vault-review schedule gets the daily cron and keeps its switch: a schedule the user turned off stays off. An active
// vault without one gets it; a deleted schedule leaves no trace (rows are hard-deleted), so it can't be told from one never
// made and comes back too. This runs once, so a schedule deleted after the update stays deleted. The Vault review agent's
// own cron, a user setting the code's defaults never refresh, moves to daily only where it is still the shipped one; its
// table belongs to the AgentConfig module and isn't there yet on a new database (the module then seeds the daily cron).
// Every statement changes only rows not yet daily, so a second run changes nothing. Down puts the twice-weekly crons back;
// the schedules Up made stay, as they can't be told from the others.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261112170000_DailyVaultReview")]
public sealed class DailyVaultReview : Migration
{
    private const string Daily = "0 6 * * *";
    private const string TwiceWeekly = "0 6 * * 1,4";
    private const string AgentDaily = "15 6 * * *";
    private const string AgentTwiceWeekly = "15 6 * * 1,4";
    private const string Description = "Review the vault: decide each stale or unlinked note, fix invalid links, and close or keep each open WWW/KI/OQ record. Each candidate taken this run has a decision with its reasons; the summary lists what changed and what is left.";

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(ScheduleCron(Daily, "cron <> '" + Daily + "'"));
        migrationBuilder.Sql(MissingSchedules());
        migrationBuilder.Sql(AgentCron(AgentTwiceWeekly, AgentDaily));
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(ScheduleCron(TwiceWeekly, "cron = '" + Daily + "'"));
        migrationBuilder.Sql(AgentCron(AgentDaily, AgentTwiceWeekly));
    }

    private static string ScheduleCron(string cron, string condition) => $"""
        UPDATE task_schedule
        SET cron = '{cron}', updated_at = now()
        WHERE task_type = 'vault-review' AND {condition};
        """;

    // The row the Tasks page saves for VaultReviewSchedule: its name, any agent, the task's description, no PBI or repos.
    private static string MissingSchedules() => $"""
        INSERT INTO task_schedule (name, agent_id, task_type, vault, cron, enabled, params)
        SELECT 'Vault review schedule', '*', 'vault-review', vault.name, '{Daily}', true,
               jsonb_build_object('description', '{Description}', 'pbiId', NULL, 'repos', '[]'::jsonb)
        FROM vault
        WHERE vault.removed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM task_schedule WHERE task_schedule.vault = vault.name AND task_schedule.task_type = 'vault-review');
        """;

    // The module's listeners reload the agent on its change notice, as after a save from the Agents page.
    private static string AgentCron(string from, string to) => $$"""
        DO $$
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            UPDATE agent_config.agent
            SET definition = jsonb_set(definition, '{schedule}', '"{{to}}"'), updated_at = now()
            WHERE id = 'vault-review' AND definition->>'schedule' = '{{from}}';

            IF FOUND THEN
                PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
            END IF;
        END $$;
        """;
}
