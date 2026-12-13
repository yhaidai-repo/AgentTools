namespace DevSecrets.DevHub.Models;

// One runnable resource of a manifest. ChecksWorkers: its after-start hooks include the worker check (Assert-WorkerConfig.ps1).
public sealed record PlannedResource(string Name, string? Repo, string[] DependsOn, int[] Ports, bool HasHealth, string[] Configurable, bool ChecksWorkers = false);
