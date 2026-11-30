using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PowerLoom.Persistence.Migrations;

// The Vault review agent looks for its tasks once a day (user decision 2026-11-30: every hour was never asked for). The hourly cron
// VaultReviewAgentPicksUpHourly stored goes back to the shipped daily one; a cron the user chose is kept, and the cron stored here before
// (0 6 * * *) is not that migration's, so it stays. Each vault's schedule makes one task a day, so the one daily pick-up has to take the
// task of every vault: the stored batch size 1 (the old default, with two vaults one task waited a day) becomes 5, any other size is kept.
// The agent's settings are a user's, the code's defaults never refresh them. Its table belongs to the AgentConfig module and isn't there
// yet on a new database (the module then seeds the daily cron and the batch size). A second run finds nothing to change.
// Down puts the batch size 1 back; the cron stays daily, as the hourly one was never wanted.
[DbContext(typeof(PowerLoomDbContext))]
[Migration("20261130220000_VaultReviewPicksUpDailyForEveryVault")]
public sealed class VaultReviewPicksUpDailyForEveryVault : Migration
{
    private const string Hourly = "15 * * * *";
    private const string Daily = "15 6 * * *";

    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(AgentSettings(Hourly, Daily, from: 1, to: 5));

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(AgentSettings(Daily, Daily, from: 5, to: 1));

    // The module's listeners reload the agent on its change notice, as after a save from the Agents page.
    private static string AgentSettings(string fromCron, string toCron, int from, int to) => $$"""
        DO $$
        DECLARE
            cron_moved integer;
            batch_moved integer;
        BEGIN
            IF to_regclass('agent_config.agent') IS NULL THEN
                RETURN;
            END IF;

            UPDATE agent_config.agent
            SET definition = jsonb_set(definition, '{schedule}', '"{{toCron}}"'), updated_at = now()
            WHERE id = 'vault-review' AND definition->>'schedule' = '{{fromCron}}' AND '{{fromCron}}' <> '{{toCron}}';
            GET DIAGNOSTICS cron_moved = ROW_COUNT;

            UPDATE agent_config.agent
            SET definition = jsonb_set(definition, '{options}', coalesce(definition->'options', '{}'::jsonb) || jsonb_build_object('batchSize', {{to}})), updated_at = now()
            WHERE id = 'vault-review' AND coalesce(definition->'options'->>'batchSize', '1') = '{{from}}';
            GET DIAGNOSTICS batch_moved = ROW_COUNT;

            IF cron_moved + batch_moved > 0 THEN
                PERFORM pg_notify('agent_config_changed', '{"kind":"agent","id":"vault-review"}');
            END IF;
        END $$;
        """;
}
