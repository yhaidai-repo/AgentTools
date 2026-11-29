using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// FlowScheduleTrigger adds one nullable jsonb column and nothing else: flows saved before it have no schedule.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowScheduleMigrationTests(PowerLoomHost host)
{
    private const string FlowId = "FL-MIG-SCHEDULE-COLUMN";
    private const string Definition = """{"nodes": [], "edges": []}""";

    [Fact]
    public async Task The_schedule_column_is_a_nullable_jsonb_that_an_older_flow_leaves_empty()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"INSERT INTO flow (id, vault, name, definition) VALUES ({FlowId}, {PowerLoomHost.Vault}, 'Migration schedule column', {Definition}::jsonb)");

        var column = await db.Database.SqlQueryRaw<string>("SELECT data_type || ',' || is_nullable AS \"Value\" FROM information_schema.columns WHERE table_name = 'flow' AND column_name = 'schedule'").SingleAsync();
        var stored = await db.Database.SqlQueryRaw<string>($"SELECT coalesce(schedule::text, 'none') AS \"Value\" FROM flow WHERE id = '{FlowId}'").SingleAsync();

        Assert.Equal(("jsonb,YES", "none"), (column, stored));
        Assert.Equal("schedule", Assert.Single(new FlowScheduleTrigger().UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.AddColumnOperation>()).Name);
        await transaction.RollbackAsync();
    }
}
