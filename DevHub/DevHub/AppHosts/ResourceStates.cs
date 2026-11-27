using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// Aspire's resource states as DevHub reads them.
public static class ResourceStates
{
    public const string NotStarted = "NotStarted";
    public const string Running = "Running";
    public const string Healthy = "Healthy";

    private static readonly HashSet<string> Dead = ["Exited", "Finished", "FailedToStart", "RuntimeUnhealthy"];

    // Anything else (Starting, Waiting, Building, Stopping ...) is on its way somewhere.
    public static bool IsStable(ResourceState resource) => resource.State is NotStarted or Running || Dead.Contains(resource.State);

    public static bool IsDead(ResourceState resource) => Dead.Contains(resource.State);

    public static bool IsStarted(ResourceState resource) => resource.State != NotStarted;

    public static bool IsRunning(ResourceState resource) => resource.State == Running;

    public static bool IsReady(ResourceState resource, bool hasHealthCheck) =>
        IsRunning(resource) && (!hasHealthCheck || resource.Health == Healthy);
}
