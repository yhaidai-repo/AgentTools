namespace PowerLoom.Features.Tasks.StopTask.Models;

// What the runner said to a Stop: it stops the run, it doesn't run the task, or (with `Error`) it didn't answer.
public sealed record RunnerStopAnswer(bool IsStopped, string? Error)
{
    public bool IsUnreachable => Error is not null;
}
