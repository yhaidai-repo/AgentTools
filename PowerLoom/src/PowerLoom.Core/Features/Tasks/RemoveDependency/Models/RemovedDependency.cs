namespace PowerLoom.Features.Tasks.RemoveDependency.Models;

// The task after the change: what it still depends on and its status (open again when nothing held it any more).
public sealed record RemovedDependency(string Id, List<string> DependsOn, string Status);
