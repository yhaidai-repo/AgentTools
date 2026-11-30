using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Features.Status;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Scheduling;

// The lines use a cron that is due once a year and a CatchUpFrom in 2027, so the host's own ticker (at the real time) never runs them.
[Collection(PowerLoomCollection.Name)]
public sealed class ScheduleCatchUpTests(PowerLoomHost host)
{
    private const string NewYearAtThree = "0 3 1 1 *";
    private const string DailyAtThree = "0 3 * * *";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);
    private static readonly DateTimeOffset NewYear = new(2027, 1, 1, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task An_occurrence_missed_while_the_app_was_off_runs_once_at_the_next_tick_and_is_recorded()
    {
        const string key = "catch-up-once";

        using var line = Line(new CronEntry(key, NewYearAtThree, new VaultProbe(PowerLoomHost.Vault, key), CatchUpFrom: NewYear));

        var restart = await TickAsync(NewYear.AddHours(7), key);
        var nextMinute = await TickAsync(NewYear.AddHours(7).AddMinutes(1), key);

        Assert.Equal(1, restart);
        Assert.Equal(0, nextMinute);
        Assert.Equal(NewYear.AddHours(3), (await LastFiredAsync())[key]);
    }

    [Fact]
    public async Task A_line_runs_at_its_exact_minute_too_and_only_once()
    {
        const string key = "catch-up-exact";

        using var line = Line(new CronEntry(key, NewYearAtThree, new VaultProbe(PowerLoomHost.Vault, key), CatchUpFrom: NewYear));

        var onTime = await TickAsync(NewYear.AddHours(3), key);
        var later = await TickAsync(NewYear.AddHours(9), key);

        Assert.Equal((1, 0), (onTime, later));
    }

    [Fact]
    public async Task A_line_without_catch_up_stays_lost_when_its_minute_passed()
    {
        const string key = "catch-up-off";

        using var line = Line(new CronEntry(key, NewYearAtThree, new VaultProbe(PowerLoomHost.Vault, key)));

        Assert.Equal(0, await TickAsync(NewYear.AddHours(7), key));
    }

    [Fact]
    public async Task A_job_that_hasnt_run_for_over_twice_its_gap_and_an_old_unstarted_scheduled_task_need_attention()
    {
        const string key = "catch-up-overdue";

        using var line = Line(new CronEntry(key, DailyAtThree, new VaultProbe(PowerLoomHost.Vault, key), CatchUpFrom: new DateTimeOffset(2099, 1, 1, 0, 0, 0, TimeSpan.Zero)));

        await RecordFiredAsync(key, DateTimeOffset.UtcNow.AddDays(-11));
        await AddScheduledTaskAsync("RT-CATCHUP-1", DateTime.UtcNow.AddDays(-3));
        await AddScheduledTaskAsync("RT-CATCHUP-2", DateTime.UtcNow.AddHours(-2));

        var status = await host.Host.GetAsJson<SystemStatus>("/api/status");

        Assert.Contains(status!.Attention, item => item.Component == ScheduleAttentionRules.JobsComponent && item.Message.Contains(key));
        Assert.Contains(status.Attention, item => item.Component == ScheduleAttentionRules.TasksComponent && item.Message.Contains("RT-CATCHUP-1"));
        Assert.DoesNotContain(status.Attention, item => item.Message.Contains("RT-CATCHUP-2"));
    }

    private async Task<int> TickAsync(DateTimeOffset minute, string key)
    {
        var ticker = host.Host.Services.GetRequiredService<ScheduleTicker>();

        var session = await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(_ => ticker.TickAsync(minute, CancellationToken.None));

        return session.Executed.MessagesOf<VaultProbe>().Count(probe => probe.Key == key);
    }

    private async Task<IReadOnlyDictionary<string, DateTimeOffset>> LastFiredAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().LastFiredAsync(CancellationToken.None);
    }

    private async Task RecordFiredAsync(string key, DateTimeOffset occurrence)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<ScheduleFireStore>().RecordAsync(key, occurrence, CancellationToken.None);
    }

    private async Task AddScheduledTaskAsync(string id, DateTime createdAt)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = "vault-review", Vault = PowerLoomHost.Vault, Title = "Scheduled", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]", CreatedAt = createdAt, Data = "{\"createdBy\":\"schedule\",\"scheduleId\":1}" });
        await db.SaveChangesAsync();
    }

    private CatchUpLine Line(CronEntry entry)
    {
        var source = host.Host.Services.GetRequiredService<CatchUpProbeCronSource>();

        source.Entries = [entry];

        return new CatchUpLine(source);
    }

    private sealed class CatchUpLine(CatchUpProbeCronSource source) : IDisposable
    {
        public void Dispose() => source.Entries = [];
    }
}
