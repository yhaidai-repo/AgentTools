using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Migrations;

namespace PowerLoom.Api.Tests.Persistence;

// TaskScheduleTimeZone adds one nullable text column and nothing else: task schedules saved before it have no zone and are read in UTC.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskScheduleTimeZoneMigrationTests(PowerLoomHost host)
{
    [Fact]
    public async Task The_time_zone_column_is_a_nullable_text_that_an_older_schedule_leaves_empty()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();

        await db.Database.ExecuteSqlAsync($"INSERT INTO task_schedule (name, agent_id, cron, vault) VALUES ('Migration time zone column', '*', '0 9 * * *', {PowerLoomHost.Vault})");

        var column = await db.Database.SqlQueryRaw<string>("SELECT data_type || ',' || is_nullable AS \"Value\" FROM information_schema.columns WHERE table_name = 'task_schedule' AND column_name = 'time_zone'").SingleAsync();
        var stored = await db.Database.SqlQueryRaw<string>("SELECT coalesce(time_zone, 'none') AS \"Value\" FROM task_schedule WHERE name = 'Migration time zone column'").SingleAsync();

        Assert.Equal(("text,YES", "none"), (column, stored));
        Assert.Equal("time_zone", Assert.Single(new TaskScheduleTimeZone().UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.AddColumnOperation>()).Name);
        await transaction.RollbackAsync();
    }
}
