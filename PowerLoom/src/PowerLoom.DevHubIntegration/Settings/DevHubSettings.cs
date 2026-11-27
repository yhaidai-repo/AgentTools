namespace PowerLoom.DevHubIntegration.Settings;

// A vault's saved DevHub settings (user decision 2026-10-13): agents with the integration switched on start chains of the
// vault's services on the Windows host through DevHub while the vault's switch is on. What the vault left empty follows the
// DevHub installed with PowerLoom (DevHubInstallationOptions.Apply).
public sealed class DevHubSettings
{
    // DevHub as Docker containers reach it; the same default as the TypeScript side (DEFAULT_DEVHUB_URL).
    public const string DefaultUrl = "http://host.docker.internal:47811";

    // Null = not switched either way: on while DevHub is installed with PowerLoom.
    public bool? Enabled { get; set; }

    public string Url { get; set; } = "";

    // The dev-secrets value dev-hub-token; written by the page, never read back by it.
    public string Token { get; set; } = "";

    // Off until a person turns it on: a branch that exists only in PowerLoom's runner cache (not pushed, written by an agent) is built on this PC only then.
    public bool BuildUnpushedBranches { get; set; }
}
