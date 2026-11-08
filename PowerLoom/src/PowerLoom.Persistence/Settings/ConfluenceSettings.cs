namespace PowerLoom.Persistence.Settings;

// A vault's Confluence integration (user decision 2026-11-09: per vault, like Azure DevOps, with its own switch and
// token). Linked pages are fetched, and the agents' Confluence tools work, only while it is enabled and configured.
public sealed class ConfluenceSettings
{
    public bool Enabled { get; set; }

    public string Site { get; set; } = "";

    public string Email { get; set; } = "";

    // An Atlassian API token (id.atlassian.com → Security → API tokens); stored in the database, never shown again.
    public string ApiToken { get; set; } = "";

    public bool IsConfigured => !string.IsNullOrWhiteSpace(Email) && !string.IsNullOrWhiteSpace(ApiToken) && HasTrustedSite;

    public bool IsActive => Enabled && IsConfigured;

    private bool HasTrustedSite => Uri.TryCreate(Site?.Trim(), UriKind.Absolute, out var site) && site.Scheme == "https" && site.UserInfo.Length == 0;

    // What a page fetch or an agent's Confluence tool says while the vault's integration can't run; null when it can.
    public string? ProblemOf(string vault)
    {
        if (!Enabled)
            return $"Confluence is off for {vault}: switch it on in Configuration → Integrations.";

        return IsConfigured ? null : $"Confluence of {vault} is incomplete: it needs the site (an https address), the account email and the API token in Configuration → Integrations.";
    }
}
