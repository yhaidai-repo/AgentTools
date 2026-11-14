namespace DevHub.AppHost.Models;

// One dependency of a resource that can point at several places (for example local and dev).
// Each option is a set of environment variables; Common applies to every option.
internal sealed record TargetManifest
{
    // "auto": the local option while the called resource runs in this AppHost, else the other one (see TargetChoices).
    public const string AutoDefault = "auto";

    public string? Default { get; init; }

    public Dictionary<string, string> Common { get; init; } = [];

    public Dictionary<string, Dictionary<string, string>> Options { get; init; } = [];
}
