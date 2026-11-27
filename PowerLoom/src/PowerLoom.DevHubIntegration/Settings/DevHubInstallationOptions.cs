using PowerLoom.DevHubIntegration.Settings.Models;

namespace PowerLoom.DevHubIntegration.Settings;

// The DevHub installed with PowerLoom (user decision 2026-11-27; compose: DevHub__Url, DevHub__Token = DEVHUB_URL,
// DEVHUB_TOKEN, which scripts/install.ps1 writes): the default of every vault that saved no URL or token of its own.
public sealed class DevHubInstallationOptions
{
    public const string Section = "DevHub";

    public string Url { get; set; } = "";

    public string Token { get; set; } = "";

    private string InstalledUrl => WithoutTrailingSlashes(Url.Trim());

    private bool IsInstalled => InstalledUrl.Length > 0 && !string.IsNullOrWhiteSpace(Token);

    // The one place the default applies here (the TypeScript side's effectiveDevHubSettings follows the same rules): a
    // vault's own URL and token win, and DevHub is on unless the vault switched it off.
    public EffectiveDevHubSettings Apply(DevHubSettings saved)
    {
        var url = saved.Url.Length > 0 ? saved.Url : DefaultUrl();
        // The installation's token goes to the installation's DevHub only, never to another address a vault names.
        var usesInstallation = IsInstalled && saved.Token.Length == 0 && WithoutTrailingSlashes(url) == InstalledUrl;
        var token = usesInstallation ? Token.Trim() : saved.Token;

        return new EffectiveDevHubSettings(saved.Enabled ?? IsInstalled, url, token, saved.BuildUnpushedBranches, usesInstallation);
    }

    private string DefaultUrl() => IsInstalled ? InstalledUrl : DevHubSettings.DefaultUrl;

    private static string WithoutTrailingSlashes(string url) => url.TrimEnd('/');
}
