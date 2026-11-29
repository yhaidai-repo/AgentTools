namespace PowerLoom.Features.Tasks.RemoveDependency.Models;

// The task after the change: what it still depends on, its status (open again when nothing held it any more) and what holds it.
public sealed record RemovedDependency(string Id, List<string> DependsOn, string Status, List<string> HeldBy);
