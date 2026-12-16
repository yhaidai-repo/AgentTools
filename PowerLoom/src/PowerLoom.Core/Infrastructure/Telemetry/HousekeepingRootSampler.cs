using System.Diagnostics;
using OpenTelemetry.Trace;
using PowerLoom.Infrastructure.Health;

namespace PowerLoom.Infrastructure.Telemetry;

// Decides for root spans only: ParentBasedSampler gives every child its parent's decision. A starting span brings no tags
// and no source, so the request is read from its HttpContext and a database call is told by its kind and name.
public sealed class HousekeepingRootSampler(IHttpContextAccessor httpContextAccessor) : Sampler
{
    // Of the traced sources only HttpClient and Npgsql start client spans, so any other client span is Npgsql's.
    private const string HttpClientSpanName = "System.Net.Http.HttpRequestOut";

    // Health checks and status polls arrive every few seconds and would fill the dashboard's store.
    private static readonly HashSet<string> UntracedRequests = new(StringComparer.OrdinalIgnoreCase)
    {
        $"GET {HealthSetup.Path}",
        "GET /api/status",
        "GET /api/status/performance",
        "POST /api/status/performance/samples",
    };

    public override SamplingResult ShouldSample(in SamplingParameters samplingParameters)
    {
        var isDropped = IsUntracedRequest(samplingParameters.Kind)
            || IsDatabaseCall(samplingParameters.Kind, samplingParameters.Name);

        return new SamplingResult(isDropped ? SamplingDecision.Drop : SamplingDecision.RecordAndSample);
    }

    private bool IsUntracedRequest(ActivityKind kind)
    {
        if (kind != ActivityKind.Server)
            return false;

        var request = httpContextAccessor.HttpContext?.Request;

        return request is not null && UntracedRequests.Contains($"{request.Method} {request.Path}");
    }

    private static bool IsDatabaseCall(ActivityKind kind, string spanName) =>
        kind == ActivityKind.Client && spanName != HttpClientSpanName;
}
