namespace DevSecrets.DevHub.Models;

// One runnable resource of a manifest.
public sealed record PlannedResource(string Name, string? Repo, string[] DependsOn, int[] Ports, bool HasHealth, string[] Configurable);
