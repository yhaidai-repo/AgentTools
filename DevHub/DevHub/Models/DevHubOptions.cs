namespace DevSecrets.DevHub.Models;

public sealed class DevHubOptions
{
    public const string Section = "DevHub";

    // Shared with PowerLoom; Start-DevHub.ps1 passes it from the dev-secrets value "dev-hub-token".
    public string Token { get; set; } = "";

    // The DevHub tool folder: the AppHost's source, its hooks and the scripts.
    public string ScriptsDir { get; set; } = "";

    // The default project's folder with manifest.json and map.json (<values>/projects/<key>, outside git).
    public string ProjectDir { get; set; } = "";

    // The dev-secrets store, where the secret values live (values.<name>.json, outside git): DEV_SECRETS_VALUES_DIR, which
    // Start-DevHub.ps1 passes on. No default.
    public string ValuesDir { get; set; } = "";

    // The folder the checkouts a start may name must be in; empty = the parent folders of the project's mapped checkouts.
    public string ReposRoot { get; set; } = "";

    // The limits of one checkout copy. A start that passes one fails; the time limit is never more than the start timeout.
    public int CopyMaxMegabytes { get; set; } = 4096;

    public int CopyMaxFiles { get; set; } = 200_000;

    public int CopyMaxSeconds { get; set; } = 180;

    public int DefaultTtlMinutes { get; set; } = 60;

    public int MaxTtlMinutes { get; set; } = 240;

    // The Aspire CLI (13.5.3): a path, or a name looked up on PATH and among the .NET global tools.
    public string AspireCli { get; set; } = "aspire";

    // One AppHost folder per project goes below it; empty = %LOCALAPPDATA%/DevHub/apphosts.
    public string AppHostsDir { get; set; } = "";

    // How long the AppHost's start, one resource command and the wait for ready resources may each take.
    public int StartTimeoutSeconds { get; set; } = 300;

    // How long one of the tool's PowerShell scripts may run before its process tree is killed.
    public int ScriptTimeoutSeconds { get; set; } = 60;

    public int PollMilliseconds { get; set; } = 2000;

    // How long a stop waits for the AppHost of a start that did not finish to show itself before it sweeps for it.
    public int AppHostGraceSeconds { get; set; } = 15;

    // A stopped stack frees its ports a few seconds after the stop returns.
    public int PortReleaseSeconds { get; set; } = 10;

    public bool HasValuesDir => !string.IsNullOrWhiteSpace(ValuesDir);

    // What DevHub starts with: a configured store that holds the dev values (a missing store is refused on its own).
    public bool CanStartWithValuesDir => !HasValuesDir || File.Exists(Path.Combine(ValuesDir, "values.dev.json"));

    // A new store has no project folder yet: DevHub runs, and every call that needs a project says how to add the first.
    public bool HasProject => !string.IsNullOrWhiteSpace(ProjectDir);

    // What DevHub starts with: no default project, or one that has its manifest.
    public bool CanStartWithProjectDir => !HasProject || File.Exists(Path.Combine(ProjectDir, "manifest.json"));

    public string NoProjectYet => $"No project set up yet; add one under {ValuesDir.TrimEnd('/', '\\')}/projects/<key>/manifest.json and restart DevHub.";
}
