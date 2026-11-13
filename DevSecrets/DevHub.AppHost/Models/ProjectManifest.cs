namespace DevHub.AppHost.Models;

internal sealed record ProjectManifest
{
    public string Project { get; init; } = "";

    // The values environment used when DEVHUB_ENV is not set.
    public string? DefaultEnvironment { get; init; }

    // Repo name to folder; a relative folder is relative to the manifest file. Repos of map.json beside it are added.
    public Dictionary<string, string> Repos { get; init; } = [];

    public Dictionary<string, HookDefinition> Hooks { get; init; } = [];

    public List<ExternalNode> External { get; init; } = [];

    public Dictionary<string, ResourceManifest> Resources { get; init; } = [];
}
