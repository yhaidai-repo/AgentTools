using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class JobRunsRetentionTests(PowerLoomHost host)
{
    private const string AgentStage = "job-runs-retention-agent";

    [Fact]
    public async Task A_real_run_removes_the_finished_job_runs_past_30_days_of_either_job_and_keeps_the_rest()
    {
        var syncOld = await AddRunAsync(JobStages.Sync, startedDaysAgo: 40, finished: true, RunOutcome.Success);
        var pullRequestsOld = await AddRunAsync(JobStages.PullRequests, startedDaysAgo: 31, finished: true, RunOutcome.Failed);
        var running = await AddRunAsync(JobStages.Sync, startedDaysAgo: 40, finished: false, RunOutcome.Success);
        var recent = await AddRunAsync(JobStages.Sync, startedDaysAgo: 29, finished: true, RunOutcome.Success);
        var agentRun = await AddRunAsync(AgentStage, startedDaysAgo: 40, finished: true, RunOutcome.Success);

        var result = await CleanAsync(dryRun: true, preview: false);

        Assert.All(result.Actions, action => Assert.True(action.Deleted));
        Assert.Equal([running, recent, agentRun], await ExistingAsync(syncOld, pullRequestsOld, running, recent, agentRun));
    }

    [Fact]
    public async Task An_old_run_that_recorded_a_status_change_stays_and_does_not_stop_the_others_going()
    {
        var referenced = await AddRunAsync(JobStages.Sync, startedDaysAgo: 40, finished: true, RunOutcome.Success);
        var unreferenced = await AddRunAsync(JobStages.PullRequests, startedDaysAgo: 41, finished: true, RunOutcome.Success);

        await AddStatusChangeAsync(referenced);

        try
        {
            var result = await CleanAsync(dryRun: false, preview: false);

            Assert.All(result.Actions, action => Assert.True(action.Deleted));
            Assert.Equal([referenced], await ExistingAsync(referenced, unreferenced));
        }
        finally
        {
            await RemoveStatusChangesAsync(referenced);
        }
    }

    [Fact]
    public async Task A_preview_deletes_nothing()
    {
        var old = await AddRunAsync(JobStages.Sync, startedDaysAgo: 40, finished: true, RunOutcome.Success);

        var result = await CleanAsync(dryRun: false, preview: true);

        Assert.All(result.Actions, action => Assert.False(action.Deleted));
        Assert.Equal([old], await ExistingAsync(old));
    }

    private async Task<long> AddRunAsync(string stage, int startedDaysAgo, bool finished, RunOutcome outcome)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var id = await JobRuns.StartAsync(db, stage, CancellationToken.None);
        var startedAt = DateTime.UtcNow.AddDays(-startedDaysAgo);
        var endedAt = finished ? startedAt.AddMinutes(1) : (DateTime?)null;

        await db.AgentRuns.Where(run => run.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(run => run.StartedAt, startedAt)
            .SetProperty(run => run.EndedAt, endedAt)
            .SetProperty(run => run.Outcome, outcome));

        return id;
    }

    private async Task AddStatusChangeAsync(long runId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.Pbi, EntityId = "job-runs-retention", ToStatus = "closed", Actor = "sync", RunId = runId });
        await db.SaveChangesAsync();
    }

    private async Task RemoveStatusChangesAsync(long runId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.StatusHistories.Where(row => row.RunId == runId).ExecuteDeleteAsync();
        await db.AgentRuns.Where(run => run.Id == runId).ExecuteDeleteAsync();
    }

    private async Task<List<long>> ExistingAsync(params long[] ids)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return await db.AgentRuns.AsNoTracking().Where(run => ids.Contains(run.Id)).OrderBy(run => run.Id).Select(run => run.Id).ToListAsync();
    }

    private async Task<CleanerResult> CleanAsync(bool dryRun, bool preview)
    {
        using var scope = host.Host.Services.CreateScope();
        var context = new CleanupContext(PowerLoomHost.Vault, new CleanupSettings { DryRun = dryRun }, DateTimeOffset.UtcNow, preview);
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().Single(candidate => candidate is JobRunsCleaner);

        return await cleaner.CleanAsync(context, CancellationToken.None);
    }
}
