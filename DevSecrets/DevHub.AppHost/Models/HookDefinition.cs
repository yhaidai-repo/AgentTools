namespace DevHub.AppHost.Models;

// A project-only step the manifest names. It runs in the resource's repo folder (the manifest folder without a repo).
// Tokens in Command and Args: {toolDir} {manifestDir} {repoDir} {resource} {path} {valuesDir} {environment}.
internal sealed record HookDefinition
{
    public string Command { get; init; } = "";

    public string[] Args { get; init; } = [];

    public int TimeoutSeconds { get; init; } = 120;

    // Several resources of one repo start together: this hook runs once per repo and AppHost start (for example patching
    // the checkout), and the others wait for it. A failed run is tried again by the next resource.
    public bool OncePerRepo { get; init; }
}
