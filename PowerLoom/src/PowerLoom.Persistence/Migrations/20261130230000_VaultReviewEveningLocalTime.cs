using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// The vault review follows the user's own time, not UTC (user decision 2026-11-30, as the cleanup's 21:00): each vault's review schedule
// creates its task at 21:00 in the vault's Work hours time zone, and the Vault review agent picks the tasks up at 21:15 in the zone of
// the vaults (the zone they share, the first vault's when they differ; null, read in UTC, when none is saved).
// Only what is still the old default moves: a vault-review schedule on `0 6 * * *` with no zone, and the agent's cron when it is one of the
// shipped ones (`0 6 * * *`, `15 6 * * *`, and the hourly `15 * * * *` the VaultReviewAgentPicksUpHourly migration stored); a cron or zone the user chose is kept.
// The agent's table belongs to the AgentConfig module and isn't there yet on a new database (the module then seeds the cron; the vaults'
// zone applies at run time). A second run finds nothing to change. Down puts the UTC crons back and drops the agent's zone.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261130230000_VaultReviewEveningLocalTime")]
public sealed class VaultReviewEveningLocalTime : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(TaskSchedulesUp);
        migrationBuilder.Sql(AgentUp);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(TaskSchedulesDown);
        migrationBuilder.Sql(AgentDown);
    }

    // The zone a vault saved in its Work hours, only when PostgreSQL knows it (an unreadable zone would never be due).
    private const string TaskSchedulesUp = """
        UPDATE task_schedule schedule
        SET cron = '0 21 * * *',
            time_zone = (
                SELECT zone.name
                FROM config c
                JOIN pg_timezone_names zone ON zone.name = c.value->>'timeZone'
                WHERE c.key = 'vault:' || schedule.vault || ':workHours'),
            updated_at = now()
        WHERE schedule.task_type = 'vault-review' AND schedule.cron = '0 6 * * *' AND schedule.time_zone IS NULL;
        """;

    private const string TaskSchedulesDown = """
        UPDATE task_schedule
        SET cron = '0 6 * * *', time_zone = NULL, updated_at = now()
        WHERE task_type = 'vault-review' AND cron = '0 21 * * *';
        """;

    // The module's listeners reload the agent on its change notice, as after a save from the Agents page.
    private const string AgentUp = """
        DO $$
        DECLARE
            vault_zone text;
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            SELECT zone.name INTO vault_zone
            FROM vault v
            JOIN config c ON c.key = 'vault:' || v.name || ':workHours'
            JOIN pg_timezone_names zone ON zone.name = c.value->>'timeZone'
            WHERE v.removed_at IS NULL
            ORDER BY v.name
            LIMIT 1;

            UPDATE agent_config.agent
            SET definition = jsonb_set(jsonb_set(definition, '{schedule}', '"15 21 * * *"'), '{scheduleTimeZone}', coalesce(to_jsonb(vault_zone), 'null'::jsonb)), updated_at = now()
            WHERE id = 'vault-review' AND definition->>'schedule' IN ('0 6 * * *', '15 6 * * *', '15 * * * *');

            IF FOUND THEN
                PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
            END IF;
        END $$;
        """;

    private const string AgentDown = """
        DO $$
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            UPDATE agent_config.agent
            SET definition = jsonb_set(definition - 'scheduleTimeZone', '{schedule}', '"15 6 * * *"'), updated_at = now()
            WHERE id = 'vault-review' AND definition->>'schedule' = '15 21 * * *';

            IF FOUND THEN
                PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
            END IF;
        END $$;
        """;
}
