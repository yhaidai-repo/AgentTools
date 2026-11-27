namespace DevHub.AppHost.Models;

// A bind mount of a container. Source is relative to the manifest folder; {toolDir} and {manifestDir} are replaced.
internal sealed record MountManifest
{
    public string Source { get; init; } = "";

    public string Target { get; init; } = "";

    public bool ReadOnly { get; init; } = true;
}
