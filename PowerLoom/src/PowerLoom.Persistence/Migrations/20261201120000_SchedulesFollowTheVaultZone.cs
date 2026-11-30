using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// A schedule has no time zone of its own any more (user decision 2026-12-01: the zone is set once, in the vault's Work hours, and every task
// schedule and flow Schedule trigger is read in it, this PC's zone while the vault chose none). Nothing is left that looks configurable:
// - task_schedule.time_zone is dropped, so every task schedule, the vault reviews included, is read in its vault's zone from now on;
// - a flow's stored schedule loses its `timeZone` key (its cron and `savedAt` stay, so no missed occurrence is run again);
// - the Vault review agent's stored description loses "your time" (the shipped text no longer says it); a description the user changed is kept.
//   The agent's table belongs to the AgentConfig module and isn't there yet on a new database.
// A schedule saved in another zone (UTC, or the zone of a browser) now fires at the same clock time in its vault's zone. The built-in vault
// review (0 21 * * *) already had its vault's zone and keeps firing at 21:00 there. Down brings the empty column back; the zones that were
// saved are not known any more.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261201120000_SchedulesFollowTheVaultZone")]
public sealed class SchedulesFollowTheVaultZone : Migration
{
    private const string FlowSchedulesUp = """
        UPDATE flow
        SET schedule = schedule - 'timeZone'
        WHERE schedule IS NOT NULL AND jsonb_typeof(schedule) = 'object' AND schedule ->> 'timeZone' IS NOT NULL;
        """;

    // The module's listeners reload the agent on its change notice, as after a save from the Agents page.
    private const string AgentDescriptionUp = """
        DO $$
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            UPDATE agent_config.agent
            SET definition = jsonb_set(definition, '{description}', to_jsonb(replace(definition->>'description', 'daily at 21:00 your time and', 'daily at 21:00 and'))), updated_at = now()
            WHERE id = 'vault-review' AND definition->>'description' LIKE '%daily at 21:00 your time and%';

            IF FOUND THEN
                PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
            END IF;
        END $$;
        """;

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "time_zone", table: "task_schedule");
        migrationBuilder.Sql(FlowSchedulesUp);
        migrationBuilder.Sql(AgentDescriptionUp);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(name: "time_zone", table: "task_schedule", type: "text", nullable: true);
    }
}
