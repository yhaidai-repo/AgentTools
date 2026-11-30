using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Agents;

// An agent that looks for tasks only every hour or less often is caught up once when its minute fell while PowerLoom was off; one that
// looks more often just fires again soon. The daily vault review is caught up (user decision 2026-11-30: it runs when missed, not more often).
[Collection(PowerLoomCollection.Name)]
public sealed class AgentCronSourceTests(PowerLoomHost host)
{
    private const string Agent = "cron-source-test-daily";
    private const string DailyPickUp = "15 6 * * *";

    private static readonly DateTimeOffset QuarterPastSix = new(2026, 12, 1, 6, 15, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset PcBackAt = new(2026, 12, 1, 9, 40, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("cron-every-two-minutes", "*/2 * * * *", false)]
    [InlineData("cron-two-hourly", "15 */2 * * *", true)]
    [InlineData("cron-daily", DailyPickUp, true)]
    public async Task Only_an_agent_that_looks_every_hour_or_less_often_is_caught_up(string agent, string schedule, bool caughtUp)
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

    [Fact]
    public async Task A_daily_pick_up_missed_while_PowerLoom_was_off_runs_once_when_it_is_back_and_not_again()
    {
        await StoreAgentAsync(Agent, DailyPickUp);

        try
        {
            var entry = (await EntriesAsync()).Single(line => line.Key == $"agent:{Agent}");
            var yesterday = new Dictionary<string, DateTimeOffset> { [entry.Key] = QuarterPastSix.AddDays(-1) };
            var today = new Dictionary<string, DateTimeOffset> { [entry.Key] = QuarterPastSix };

            Assert.Equal(QuarterPastSix, CronCatchUp.OccurrenceToRun(entry, yesterday, PcBackAt));
            Assert.Null(CronCatchUp.OccurrenceToRun(entry, today, PcBackAt));
        }
        finally
        {
            await RemoveAgentAsync(Agent);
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
