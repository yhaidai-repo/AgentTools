using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.Api.Tests.Ado;

[Collection(PowerLoomCollection.Name)]
public sealed class JobRunsTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_job_run_finished_after_its_job_was_cancelled_ends_failed_with_an_end_time_and_the_error()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var runId = await JobRuns.StartAsync(db, JobStages.Sync, CancellationToken.None);
        using var cancelled = new CancellationTokenSource();

        await cancelled.CancelAsync();
        await JobRuns.FinishAsync(db, runId, RunOutcome.Failed, "The operation was canceled.");

        var run = await db.AgentRuns.AsNoTracking().SingleAsync(row => row.Id == runId);

        Assert.Equal(RunOutcome.Failed, run.Outcome);
        Assert.Equal("The operation was canceled.", run.Error);
        Assert.NotNull(run.EndedAt);
    }
}
