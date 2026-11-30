using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// The Vault review agent looked for its tasks once a day (15 6 * * *); with two vaults one task waited a day. It now looks every
// hour like the other agents (user decision 2026-11-30). The agent's cron is a setting the code's defaults never refresh, so this
// moves it only where it is still the shipped daily one; a cron the user chose is kept. Its table belongs to the AgentConfig module
// and isn't there yet on a new database (the module then seeds the hourly cron). A second run finds nothing to change.
// Down puts the daily cron back where the hourly one is.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261130210000_VaultReviewAgentPicksUpHourly")]
public sealed class VaultReviewAgentPicksUpHourly : Migration
{
    private const string Daily = "15 6 * * *";
    private const string Hourly = "15 * * * *";

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(AgentCron(Daily, Hourly));

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(AgentCron(Hourly, Daily));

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
