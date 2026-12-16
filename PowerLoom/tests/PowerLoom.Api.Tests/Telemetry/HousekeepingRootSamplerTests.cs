using System.Diagnostics;
using OpenTelemetry.Trace;
using PowerLoom.Infrastructure.Telemetry;

namespace PowerLoom.Api.Tests.Telemetry;

public sealed class HousekeepingRootSamplerTests
{
    private const string RequestSpan = "Microsoft.AspNetCore.Hosting.HttpRequestIn";
    private const string HttpClientSpan = "System.Net.Http.HttpRequestOut";
    private const string DatabaseSpan = "postgresql";

    private readonly HttpContextAccessor _httpContextAccessor = new();

    [Theory]
    [InlineData("GET", "/health")]
    [InlineData("GET", "/api/status")]
    [InlineData("GET", "/API/Status")]
    [InlineData("GET", "/api/status/performance")]
    [InlineData("POST", "/api/status/performance/samples")]
    public void A_housekeeping_request_is_dropped(string method, string path)
    {
        ReceiveRequest(method, path);

        var decision = Decide(RequestSpan, ActivityKind.Server);

        Assert.Equal(SamplingDecision.Drop, decision);
    }

    [Theory]
    [InlineData("GET", "/api/vaults")]
    [InlineData("GET", "/health/runner")]
    [InlineData("POST", "/api/status")]
    [InlineData("GET", "/api/status/telemetry/logs")]
    public void Every_other_request_is_kept(string method, string path)
    {
        ReceiveRequest(method, path);

        var decision = Decide(RequestSpan, ActivityKind.Server);

        Assert.Equal(SamplingDecision.RecordAndSample, decision);
    }

    [Theory]
    [InlineData(ActivityTraceFlags.Recorded, SamplingDecision.RecordAndSample)]
    [InlineData(ActivityTraceFlags.None, SamplingDecision.Drop)]
    public void A_child_of_a_request_follows_the_requests_decision(ActivityTraceFlags parentFlags, SamplingDecision expected)
    {
        var decision = Decide(HttpClientSpan, ActivityKind.Client, ParentWith(parentFlags));

        Assert.Equal(expected, decision);
    }

    [Theory]
    [InlineData("postgresql")]
    [InlineData("CONNECT powerloom")]
    public void A_database_call_outside_any_trace_is_dropped(string spanName)
    {
        var decision = Decide(spanName, ActivityKind.Client);

        Assert.Equal(SamplingDecision.Drop, decision);
    }

    [Fact]
    public void A_database_call_inside_a_kept_trace_is_kept()
    {
        var decision = Decide(DatabaseSpan, ActivityKind.Client, ParentWith(ActivityTraceFlags.Recorded));

        Assert.Equal(SamplingDecision.RecordAndSample, decision);
    }

    [Theory]
    [InlineData(HttpClientSpan, ActivityKind.Client)]
    [InlineData("send", ActivityKind.Producer)]
    [InlineData("receive", ActivityKind.Consumer)]
    public void Other_work_outside_a_request_is_kept(string spanName, ActivityKind kind)
    {
        var decision = Decide(spanName, kind);

        Assert.Equal(SamplingDecision.RecordAndSample, decision);
    }

    private void ReceiveRequest(string method, string path)
    {
        var context = new DefaultHttpContext();

        context.Request.Method = method;
        context.Request.Path = path;

        _httpContextAccessor.HttpContext = context;
    }

    private SamplingDecision Decide(string spanName, ActivityKind kind, ActivityContext parent = default)
    {
        var sampler = new ParentBasedSampler(new HousekeepingRootSampler(_httpContextAccessor));
        var parameters = new SamplingParameters(parent, ActivityTraceId.CreateRandom(), spanName, kind);

        return sampler.ShouldSample(parameters).Decision;
    }

    private static ActivityContext ParentWith(ActivityTraceFlags flags) =>
        new(ActivityTraceId.CreateRandom(), ActivitySpanId.CreateRandom(), flags);
}
