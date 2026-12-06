using PowerLoom.Common.Extensions;
using PowerLoom.Contracts;
using PowerLoom.Features.Status.Performance.Models;

namespace PowerLoom.Features.Status.Performance;

// What a service may post into the performance history. A day of minutes per call bounds a sampler that was cut off from
// the API for a while; a minute ahead allows for the services' clocks drifting apart a little.
public static class PerformanceReportCheck
{
    public const int MaxSamples = 1440;

    public static Problem? ProblemOf(ReportedPerformance report, DateTime now)
    {
        if (!PerformanceServices.IsReported(report.Service))
            return Problem.Invalid($"Unknown service. One of: {string.Join(", ", PerformanceServices.All.Where(PerformanceServices.IsReported))}.");

        if (report.Samples is null || report.Samples.Count is 0 or > MaxSamples)
            return Problem.Invalid($"Send 1–{MaxSamples} samples.");

        var latest = PerformanceAccumulator.MinuteOf(now).AddMinutes(1);
        var invalid = report.Samples.FirstOrDefault(sample => !IsValid(sample, latest));

        return invalid is null ? null : Problem.Invalid("Each sample needs a whole UTC minute no later than the next one, a non-empty instance id, and finite, non-negative totals.");
    }

    // Minutes the retention has already dropped are left out instead of refused: a sampler back from an outage keeps the rest.
    public static IReadOnlyList<PerformanceSample> KeptSamples(ReportedPerformance report, DateTime oldestKept)
    {
        return report.Samples.Where(sample => sample.Minute >= oldestKept).Select(sample => sample.ToSample()).ToList();
    }

    private static bool IsValid(ReportedPerformanceSample sample, DateTime latest)
    {
        return sample.Minute.IsWholeUtcMinute() && sample.Minute <= latest && sample.InstanceId != Guid.Empty && sample.Requests >= 0
            && sample.DurationMs.IsFiniteNonNegative() && sample.WorkingSetBytes is null or >= 0 && (sample.CpuMs is null || sample.CpuMs.Value.IsFiniteNonNegative())
            && sample.InProgress is null or >= 0;
    }
}
