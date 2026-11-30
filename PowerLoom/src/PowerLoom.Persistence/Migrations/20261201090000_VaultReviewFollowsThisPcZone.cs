using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// A zone nobody chose is this PC's, not UTC (user decision 2026-12-01). VaultReviewEveningLocalTime read a vault without Work hours as UTC,
// and a vault whose shipped hours (UTC, Monday to Friday, 09:00-17:00) were saved by default as UTC too, so a review that was set from that
// fallback moves to the zone the vault really has: the zone it chose in its Work hours, else this PC's (POWERLOOM_TIME_ZONE of the API;
// when it names no zone PostgreSQL knows, only a vault that chose a zone moves).
// - A vault-review schedule on the shipped `0 21 * * *` with no zone or UTC gets that zone; a cron the user changed, and a zone other than
//   UTC, are kept.
// - The Vault review agent's `scheduleTimeZone` UTC is dropped when the first vault (by name, as VaultReviewEveningLocalTime took it) has no
//   Work hours of its own: the agent then reads its 21:15 in the zone the vaults have (VaultReviewTime). One saved by the user for another
//   vault's hours is kept. The agent's table belongs to the AgentConfig module and isn't there yet on a new database.
// Hours count as the vault's own when they differ from the shipped ones, as WorkHoursDefaults decides at run time. A second run finds
// nothing to change. Down changes nothing: which zones came from the fallback is not known any more.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261201090000_VaultReviewFollowsThisPcZone")]
public sealed class VaultReviewFollowsThisPcZone(string? hostZone) : Migration
{
    // Migrations are created without arguments; the API's environment names the PC's zone.
    public VaultReviewFollowsThisPcZone() : this(Environment.GetEnvironmentVariable("POWERLOOM_TIME_ZONE"))
    {
    }

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(TaskSchedulesUp(hostZone));
        migrationBuilder.Sql(AgentUp);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
    }

    // `c` is the vault's Work hours row, null for none: every coalesce then gives the shipped value.
    private const string HoursAreShipped = """
        coalesce(c.value->>'timeZone', 'UTC') = 'UTC'
        AND coalesce(c.value->'days', '[1,2,3,4,5]'::jsonb) = '[1,2,3,4,5]'::jsonb
        AND coalesce(c.value->>'start', '09:00') = '09:00'
        AND coalesce(c.value->>'end', '17:00') = '17:00'
        """;

    private static string TaskSchedulesUp(string? hostZone) => $$"""
        DO $$
        DECLARE
            host_zone text;
        BEGIN
            SELECT name INTO host_zone FROM pg_timezone_names WHERE name = '{{Literal(hostZone)}}';

            UPDATE task_schedule schedule
            SET time_zone = zones.zone, updated_at = now()
            FROM (
                SELECT v.name AS vault,
                       CASE WHEN NOT ({{HoursAreShipped}}) AND known.name IS NOT NULL THEN known.name ELSE host_zone END AS zone
                FROM vault v
                LEFT JOIN config c ON c.key = 'vault:' || v.name || ':workHours'
                LEFT JOIN pg_timezone_names known ON known.name = c.value->>'timeZone') zones
            WHERE schedule.vault = zones.vault
              AND schedule.task_type = 'vault-review' AND schedule.cron = '0 21 * * *'
              AND (schedule.time_zone IS NULL OR schedule.time_zone = 'UTC')
              AND zones.zone IS NOT NULL AND zones.zone IS DISTINCT FROM schedule.time_zone;
        END $$;
        """;

    // The module's listeners reload the agent on its change notice, as after a save from the Agents page.
    private const string AgentUp = $$"""
        DO $$
        DECLARE
            first_has_shipped_hours boolean;
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            SELECT {{HoursAreShipped}} INTO first_has_shipped_hours
            FROM vault v
            LEFT JOIN config c ON c.key = 'vault:' || v.name || ':workHours'
            WHERE v.removed_at IS NULL
            ORDER BY v.name
            LIMIT 1;

            IF coalesce(first_has_shipped_hours, true) THEN
                UPDATE agent_config.agent
                SET definition = definition - 'scheduleTimeZone', updated_at = now()
                WHERE id = 'vault-review' AND definition->>'schedule' = '15 21 * * *' AND definition->>'scheduleTimeZone' = 'UTC';

                IF FOUND THEN
                    PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
                END IF;
            END IF;
        END $$;
        """;

    private static string Literal(string? value) => (value ?? "").Trim().Replace("'", "''");
}
