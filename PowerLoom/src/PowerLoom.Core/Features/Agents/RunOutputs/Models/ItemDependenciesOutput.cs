namespace PowerLoom.Features.Agents.RunOutputs.Models;

// The items that carry a run's work on wait for the items it asked: `Add` joins their dependsOn (a set: a repeat adds nothing).
public sealed record ItemDependenciesOutput(List<string> ItemIds, List<string> Add);
