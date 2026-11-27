namespace DevSecrets.DevHub.Models;

// What DevHub needs of a project's manifest: the resources that can start, and the repos' checkout folders.
public sealed record StackManifest(IReadOnlyDictionary<string, PlannedResource> Resources, IReadOnlyDictionary<string, string> Repos, string? DefaultEnvironment);
