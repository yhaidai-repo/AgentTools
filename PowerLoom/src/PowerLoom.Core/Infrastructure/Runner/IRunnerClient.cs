using PowerLoom.Infrastructure.Runner.Models;

namespace PowerLoom.Infrastructure.Runner;

public interface IRunnerClient
{
    Task<RunnerAnswer> StartAsync(RunnerRequest request, CancellationToken cancellation);

    // Stop on the run page: false when the task isn't one of those running.
    Task<bool> StopAsync(string taskId, CancellationToken cancellation);

    // Cancel on one agent session's worker run, leaving the run that asked going: false when that run isn't working there.
    Task<bool> StopSessionAsync(long runId, CancellationToken cancellation);

    // Never throws: an unreachable runner is an answer (the dashboard shows it); the dispatch reads the free slots from it.
    Task<RunnerHealth> HealthAsync(CancellationToken cancellation);
}
