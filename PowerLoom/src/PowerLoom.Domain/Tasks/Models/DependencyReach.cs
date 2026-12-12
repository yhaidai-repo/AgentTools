namespace PowerLoom.Domain.Tasks.Models;

// A task whose `dependsOn` chain reaches a target: the ids on the way, comma separated, the target last.
public sealed record DependencyReach(string Origin, string Path);
