using System.Text.Json;

namespace DevSecrets.DevHub.Models;

// What a project's stack is meant to run, kept so a restarted AppHost gets it back, and whose it is until when, kept so
// a restarted DevHub knows. Requested: the services someone
// asked for; Resources adds what they depend on, in start order. Switches: per resource, dependency to chosen target.
// Checkouts: the folders on this PC the request named, per repo. Repos: the folders that replace the checkouts (a
// branch's worktree, an imported commit, DevHub's copy of a named checkout).
public sealed record DesiredStack
{
    public string? Owner { get; init; }

    public DateTimeOffset? StartedAt { get; init; }

    public DateTimeOffset? ExpiresAt { get; init; }

    public string? Branch { get; init; }

    public string? Environment { get; init; }

    public bool StrictBranch { get; init; }

    public StackSource[] Sources { get; init; } = [];

    public Dictionary<string, string> Checkouts { get; init; } = [];

    public Dictionary<string, JsonElement> Config { get; init; } = [];

    public string[] Requested { get; init; } = [];

    public string[] Resources { get; init; } = [];

    public Dictionary<string, Dictionary<string, string>> Switches { get; init; } = [];

    public Dictionary<string, string> Repos { get; init; } = [];
}
