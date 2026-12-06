namespace PowerLoom.Features.Status.Performance;

// The services whose performance PowerLoom keeps: a fixed list, so the number of stored series can't grow (KI-038).
// "sandboxes" and "browser" are containers the sandbox service reads from Docker; the others report themselves.
public static class PerformanceServices
{
    public const string Api = "api";

    public static readonly IReadOnlyList<string> All = [Api, "web", "flow", "config", "mcp", "agent-runner", "sandbox", "sandboxes", "browser"];

    public static bool IsKnown(string? service) => service is not null && All.Contains(service);

    public static bool IsReported(string? service) => IsKnown(service) && service != Api;
}
