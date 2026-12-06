namespace PowerLoom.Features.Status.Performance.Models;

// One service's unsaved minutes, as its sampler (@powerloom/metrics) posts them once a minute.
public sealed record ReportedPerformance(string Service, IReadOnlyList<ReportedPerformanceSample> Samples);
