namespace DevSecrets.DevHub.Models;

// A resource as the AppHost describes it, without the environment, commands and reports that make the answer large.
public sealed record ResourceState(string Name, string State, string? Health, IReadOnlyDictionary<string, string> Targets, string[] Urls);
