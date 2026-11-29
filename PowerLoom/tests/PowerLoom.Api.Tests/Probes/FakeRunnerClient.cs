using PowerLoom.Infrastructure.Runner;
using PowerLoom.Infrastructure.Runner.Models;

namespace PowerLoom.Api.Tests.Probes;

// Stands in for the agent-runner's port: answers busy as often as `BusyAnswers` says, then accepts; never calls back.
public sealed class FakeRunnerClient : IRunnerClient
{
    private readonly Lock _lock = new();
    private int _stopsInFlight;

    public int BusyAnswers { get; set; }

    public List<RunnerRequest> Requests { get; } = [];

    // Unreachable unless a test says otherwise.
    public RunnerHealth Health { get; set; } = Unreachable;

    public static RunnerHealth Unreachable => RunnerHealth.Unreachable("no runner in the tests");

    // The task the runner says it runs, for Stop.
    public string? Running { get; set; }

    // More tasks the runner runs at once (its slots), for Stop.
    public HashSet<string> RunningTasks { get; } = [];

    // What a run's end does to its task, called once the runner has accepted a Stop (a real run ends and blocks its task a moment later).
    public Func<string, Task>? OnStopped { get; set; }

    // Called when a Stop arrives, before the runner answers: a run that ended by itself just then.
    public Func<string, Task>? BeforeStop { get; set; }

    // How long the runner takes to answer a Stop, and the most Stops it had open at once.
    public TimeSpan StopDelay { get; set; }

    public int MaxConcurrentStops { get; set; }

    public List<string> Stops { get; } = [];

    // Thrown by Stop when set: a runner that times out or can't be reached.
    public Exception? StopError { get; set; }

    public Task<RunnerHealth> HealthAsync(CancellationToken cancellation) => Task.FromResult(Health);

    public async Task<bool> StopAsync(string taskId, CancellationToken cancellation)
    {
        if (BeforeStop is not null)
        {
            await BeforeStop(taskId);
        }

        var isRunning = await AnswerStopAsync(taskId, cancellation);

        if (isRunning && OnStopped is not null)
        {
            await OnStopped(taskId);
        }

        return isRunning;
    }

    private async Task<bool> AnswerStopAsync(string taskId, CancellationToken cancellation)
    {
        NoteStopArrived();

        try
        {
            await Task.Delay(StopDelay, cancellation);

            return IsRunning(taskId);
        }
        finally
        {
            Interlocked.Decrement(ref _stopsInFlight);
        }
    }

    private void NoteStopArrived()
    {
        var inFlight = Interlocked.Increment(ref _stopsInFlight);

        lock (_lock)
        {
            MaxConcurrentStops = Math.Max(MaxConcurrentStops, inFlight);
        }
    }

    private bool IsRunning(string taskId)
    {
        lock (_lock)
        {
            Stops.Add(taskId);

            if (StopError is not null)
            {
                throw StopError;
            }

            return Running == taskId || RunningTasks.Contains(taskId);
        }
    }

    // The agent session's worker run the runner says it works on, for its Cancel.
    public long? RunningSession { get; set; }

    public List<long> SessionStops { get; } = [];

    public Task<bool> StopSessionAsync(long runId, CancellationToken cancellation)
    {
        lock (_lock)
        {
            SessionStops.Add(runId);

            return Task.FromResult(RunningSession == runId);
        }
    }

    public Task<RunnerAnswer> StartAsync(RunnerRequest request, CancellationToken cancellation)
    {
        lock (_lock)
        {
            Requests.Add(request);

            if (BusyAnswers > 0)
            {
                BusyAnswers -= 1;

                return Task.FromResult(RunnerAnswer.Busy);
            }

            return Task.FromResult(RunnerAnswer.Accepted);
        }
    }
}
