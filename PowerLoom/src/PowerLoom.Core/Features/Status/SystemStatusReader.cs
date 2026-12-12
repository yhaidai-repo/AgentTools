using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Status.Models;
using PowerLoom.Features.Status.Probes;
using PowerLoom.Features.Updates;
using PowerLoom.Infrastructure.Health;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Features.Status;

// One read of everything the Application tab shows, in the order the attention rules need it. With a vault, what belongs to
// another vault (its tasks, connections, schedules) is left out; PowerLoom-wide parts stay.
public sealed class SystemStatusReader(
    PowerLoomDbContext db,
    ScheduleTicker ticker,
    IRunnerClient runner,
    IOptions<RunnerOptions> runnerOptions,
    VaultStatusProbe vaults,
    MessagingStatusProbe messaging,
    RunsStatusProbe runs,
    SyncFailuresProbe syncFailures,
    SchedulesStatusProbe schedules,
    ScheduledJobsProbe scheduledJobs,
    StalledScheduledTasksProbe stalledTasks,
    BudgetStatusProbe budget,
    OutsideAccessProbe outside,
    CleanupStatusProbe cleanups,
    ConfluenceStatusProbe confluence,
    ReplacedEditsStore replacedEdits,
    CronEntryReader cronEntries,
    TimeProvider clock)
{
    public async Task<SystemStatus> ReadAsync(string? vault, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow();
        var entries = await cronEntries.ReadForVaultAsync(vault, cancellation);
        var database = await DatabaseAsync(cancellation);
        var tickerStatus = Ticker(now);
        var runnerStatus = await RunnerAsync(cancellation);
        var messagingStatus = await messaging.ReadAsync(now, cancellation);
        var inProgress = await runs.InProgressAsync(now, vault, cancellation);
        var syncs = await runs.RecentSyncsAsync(cancellation);
        var budgetStatus = await budget.ReadAsync(now, cancellation);
        var outsideReport = OutsideAccessRules.Evaluate(await outside.ReadAsync(now, vault, cancellation));
        var attention = AttentionRules.Evaluate(database, tickerStatus, runnerStatus, messagingStatus, inProgress, budgetStatus).Concat(await SyncFailureAttentionAsync(vault, cancellation)).Concat(outsideReport.Attention).Concat(await ScheduleAttentionAsync(now, entries, vault, cancellation)).Concat(ReplacedEditsAttention.Of(await replacedEdits.ListAsync(cancellation))).ToList();

        return new SystemStatus(now, database, tickerStatus, runnerStatus, await confluence.IsConfiguredAsync(cancellation), await vaults.ReadAsync(cancellation), messagingStatus, inProgress, schedules.Read(now, entries), syncs, budgetStatus, outsideReport.States, await cleanups.ReadAsync(cancellation), attention);
    }

    private async Task<IEnumerable<Attention>> SyncFailureAttentionAsync(string? vault, CancellationToken cancellation)
    {
        var streaks = await syncFailures.ReadAsync([JobStages.Sync, JobStages.PullRequests], vault, cancellation);

        return SyncFailureRules.Warnings(streaks);
    }

    private async Task<List<Attention>> ScheduleAttentionAsync(DateTimeOffset now, IReadOnlyList<CronEntry> entries, string? vault, CancellationToken cancellation)
    {
        var jobs = await scheduledJobs.ReadAsync(entries, cancellation);
        var tasks = await stalledTasks.ReadAsync(now - ScheduleAttentionRules.StalledTaskAfter, vault, cancellation);

        return ScheduleAttentionRules.MissedRuns(jobs, now).Concat(ScheduleAttentionRules.StalledTasks(tasks, now)).ToList();
    }

    private async Task<ComponentState> DatabaseAsync(CancellationToken cancellation)
    {
        var watch = Stopwatch.StartNew();

        try
        {
            await db.Database.ExecuteSqlRawAsync("select 1", cancellation);

            return new ComponentState(StateLevel.Ok, $"answers in {watch.ElapsedMilliseconds} ms");
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            return new ComponentState(StateLevel.Failed, error.Message);
        }
    }

    private TickerStatus Ticker(DateTimeOffset now)
    {
        var since = ticker.LastTickAt ?? ticker.StartedAt;
        var state = since is null ? StateLevel.Failed : now - since.Value <= ScheduleTickerHealthCheck.MaxSilence ? StateLevel.Ok : StateLevel.Degraded;

        return new TickerStatus(state, ticker.StartedAt, ticker.LastTickAt);
    }

    private async Task<RunnerStatus> RunnerAsync(CancellationToken cancellation)
    {
        var health = await runner.HealthAsync(cancellation);

        return new RunnerStatus(health.Reachable ? StateLevel.Ok : StateLevel.Degraded, health.Reachable, health.RunningTask, health.RunningTasks, health.MaxParallelRuns, runnerOptions.Value.Url, health.Detail);
    }
}
