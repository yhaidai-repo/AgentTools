using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration;

// The env defaults from before Confluence was a per-vault integration (user decision 2026-11-09): the account's email and
// API token (.env) and the site. Only a vault with no Confluence settings of its own uses them, as its fallback, so an
// install that worked keeps working; saving the vault's integration in Configuration replaces them for that vault.
public sealed class ConfluenceOptions
{
    public const string Section = "Confluence";

    public string Email { get; set; } = "";

    public string ApiToken { get; set; } = "";

    public string Site { get; set; } = "";

    // The old PowerLoom-wide account as a vault's settings: switched on, as it always was; what the old Settings page saved
    // wins over the env default, and a value never saved (or saved empty) leaves the env one.
    public ConfluenceSettings AsFallback(LegacyConfluenceDefaults saved) => new()
    {
        Enabled = true,
        Email = Saved(saved.ConfluenceEmail) ?? Email,
        ApiToken = ApiToken,
        Site = Saved(saved.ConfluenceSite) ?? Site,
    };

    private static string? Saved(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}
