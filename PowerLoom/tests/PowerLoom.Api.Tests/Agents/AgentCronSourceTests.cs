using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Agents;

// An agent that looks for tasks every hour or oftener just fires again soon; one that looks less often is caught up once
// when a minute was missed while PowerLoom was off.
[Collection(PowerLoomCollection.Name)]
public sealed class AgentCronSourceTests(PowerLoomHost host)
{
    [Theory]
    [InlineData("cron-hourly", "15 * * * *", false)]
    [InlineData("cron-every-two-minutes", "*/2 * * * *", false)]
    [InlineData("cron-two-hourly", "15 */2 * * *", true)]
    [InlineData("cron-daily", "15 6 * * *", true)]
    public async Task Only_an_agent_that_looks_less_often_than_hourly_is_caught_up(string agent, string schedule, bool caughtUp)
    {
        await StoreAgentAsync(agent, schedule);

        try
        {
            var entry = (await EntriesAsync()).Single(line => line.Key == $"agent:{agent}");

            Assert.Equal(caughtUp, entry.CatchUpFrom is not null);
        }
        finally
        {
            await RemoveAgentAsync(agent);
        }
    }

    private async Task<IReadOnlyList<CronEntry>> EntriesAsync()
    {
        var source = host.Host.Services.GetServices<ICronSource>().OfType<AgentCronSource>().Single();

        return await source.EntriesAsync(CancellationToken.None);
    }

    private async Task StoreAgentAsync(string agent, string schedule)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({agent}, jsonb_build_object('id', {agent}, 'label', {agent}, 'enabled', true, 'schedule', {schedule}::text)) ON CONFLICT (id) DO NOTHING");
    }

    private async Task RemoveAgentAsync(string agent)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {agent}");
    }
}
