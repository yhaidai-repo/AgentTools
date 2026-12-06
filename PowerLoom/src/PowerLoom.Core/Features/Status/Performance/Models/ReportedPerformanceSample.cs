namespace PowerLoom.Features.Status.Performance.Models;

// A minute's absolute totals of one process: a resent minute replaces nothing smaller, so retries can't count twice.
public sealed record ReportedPerformanceSample(DateTime Minute, Guid InstanceId, long Requests, double DurationMs, long? WorkingSetBytes, double? CpuMs, long? InProgress)
{
    // The version only orders a process's own acknowledgements; a posted minute has none.
    public PerformanceSample ToSample() => new(Minute, InstanceId, Requests, DurationMs, WorkingSetBytes, 0, CpuMs, InProgress);
}
