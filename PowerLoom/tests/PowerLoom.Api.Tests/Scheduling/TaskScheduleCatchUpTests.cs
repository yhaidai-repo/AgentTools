using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Vaults;
using PowerLoom.Features.Tasks.Schedules;
using PowerLoom.Features.Tasks.Schedules.Models;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Scheduling;

// A task schedule through the real ticker, in 2027 so the host's own ticker (at the real time) does not meet it: a time missed while
// PowerLoom was off makes the task once, an occurrence never makes it twice, and a schedule whose previous task still waits makes none.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskScheduleCatchUpTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly DateTimeOffset NineOnMarchFirst = new(2027, 3, 1, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Downtime_across_one_occurrence_makes_one_task_and_the_next_tick_makes_none()
    {
        var id = await SaveScheduleAsync("Task catch-up one", "0 9 * * *");

        var restart = await TickAsync(NineOnMarchFirst.AddHours(1), id);
        var nextMinute = await TickAsync(NineOnMarchFirst.AddHours(1).AddMinutes(1), id);

        Assert.Equal((1, 0), (restart, nextMinute));
        Assert.Equal(1, await TaskCountAsync(id));
        Assert.Equal(NineOnMarchFirst, (await LastFiredAsync())[ScheduleKeys.LineOf(id)]);
    }

    [Fact]
    public async Task Downtime_across_three_occurrences_still_makes_one_run_for_the_latest()
    {
        var id = await SaveScheduleAsync("Task catch-up three", "0 9 * * *");

        var restart = await TickAsync(NineOnMarchFirst.AddDays(3).AddHours(1), id);

        Assert.Equal(1, restart);
        Assert.Equal(NineOnMarchFirst.AddDays(3), (await LastFiredAsync())[ScheduleKeys.LineOf(id)]);
    }

    [Fact]
    public async Task A_schedule_saved_after_the_time_gets_no_task_for_it()
    {
        var id = await SaveScheduleAsync("Task saved late", "0 9 * * *");
        var earlierToday = new DateTimeOffset(DateTimeOffset.UtcNow.Date, TimeSpan.Zero).AddHours(8);

        Assert.Equal(0, await TickAsync(earlierToday, id));
        Assert.Equal(0, await TaskCountAsync(id));
    }

    [Fact]
    public async Task A_schedule_whose_previous_task_still_waits_makes_no_second_one_and_still_records_the_occurrence()
    {
        var id = await SaveScheduleAsync("Task still waits", "0 9 * * *");

        await TickAsync(NineOnMarchFirst.AddHours(1), id);
        var nextDay = await TickAsync(NineOnMarchFirst.AddDays(1).AddHours(1), id);

        Assert.Equal(1, nextDay);
        Assert.Equal(1, await TaskCountAsync(id));
        Assert.Equal(NineOnMarchFirst.AddDays(1), (await LastFiredAsync())[ScheduleKeys.LineOf(id)]);
        Assert.Contains("still waits", await LastResultAsync(id));
    }

    [Fact]
    public async Task A_schedule_is_read_in_its_vault_s_zone()
    {
        await TestVaultZone.SetAsync(host, "Europe/Kyiv");

        try
        {
            var id = await SaveScheduleAsync("Task in Kyiv", "0 9 * * *");

            await TickAsync(new DateTimeOffset(2027, 3, 1, 7, 30, 0, TimeSpan.Zero), id);

            Assert.Equal(new DateTimeOffset(2027, 3, 1, 7, 0, 0, TimeSpan.Zero), (await LastFiredAsync())[ScheduleKeys.LineOf(id)]);
        }
        finally
        {
            await TestVaultZone.ResetAsync(host);
        }
    }

    private async Task<int> SaveScheduleAsync(string name, string cron)
    {
        var input = new ScheduleInput(null, name, PowerLoomHost.Vault, cron, true, "vault-review", "Review", null, []);
        var saved = await host.Host.PutJson(input, "/api/task-schedules").Receive<SavedSchedule>();

        return saved!.Id;
    }

    private async Task<int> TickAsync(DateTimeOffset minute, int scheduleId)
    {
        var ticker = host.Host.Services.GetRequiredService<ScheduleTicker>();

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => ticker.TickAsync(minute, CancellationToken.None));

        return session.Executed.MessagesOf<CreateScheduledTask>().Count(message => message.ScheduleId == scheduleId);
    }

    private async Task<int> TaskCountAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.SqlQuery<int>($"select count(*)::int as \"Value\" from local_item where (data->>'scheduleId')::int = {scheduleId}").SingleAsync();
    }

    private async Task<string?> LastResultAsync(int scheduleId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().TaskSchedules.Where(row => row.Id == scheduleId).Select(row => row.LastResult).SingleAsync();
    }

    private async Task<IReadOnlyDictionary<string, DateTimeOffset>> LastFiredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().LastFiredAsync(CancellationToken.None);
    }
}
