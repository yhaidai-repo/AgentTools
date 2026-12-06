using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.Status.Performance.Models;
using PowerLoom.Infrastructure.Http;
using Wolverine.Http;

namespace PowerLoom.Features.Status.Performance;

public static class PerformanceEndpoint
{
    // A day of buffered minutes (1440 samples) is about 250 KB; the default limit (30 MB) would take far more than a sampler ever sends.
    public const long MaxReportBytes = 1024 * 1024;

    [WolverineGet("/api/status/performance")]
    public static async Task<Results<Ok<PerformanceHistory>, ProblemHttpResult>> Get(string? service, [FromServices] PerformanceStore store, TimeProvider clock, CancellationToken cancellation)
    {
        var chosen = service ?? PerformanceServices.Api;

        if (!PerformanceServices.IsKnown(chosen))
            return Problem.Invalid($"Unknown service. One of: {string.Join(", ", PerformanceServices.All)}.").ToProblemResult();

        return TypedResults.Ok(await store.ReadAsync(chosen, clock.GetUtcNow().UtcDateTime, cancellation));
    }

    // The other services' samplers post here once a minute (KI-038); the service token guards it like every write.
    [WolverinePost("/api/status/performance/samples")]
    [RequestSizeLimit(MaxReportBytes)]
    public static async Task<Results<NoContent, ProblemHttpResult>> Report(ReportedPerformance report, [FromServices] PerformanceStore store, TimeProvider clock, CancellationToken cancellation)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var problem = PerformanceReportCheck.ProblemOf(report, now);

        if (problem is not null)
            return problem.ToProblemResult();

        await store.SaveAsync(report.Service, PerformanceReportCheck.KeptSamples(report, store.OldestKept(now)), now, cancellation);

        return TypedResults.NoContent();
    }
}
