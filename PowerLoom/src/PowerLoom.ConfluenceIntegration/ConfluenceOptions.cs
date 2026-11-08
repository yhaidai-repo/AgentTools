using PowerLoom.Persistence.Settings;

namespace PowerLoom.ConfluenceIntegration;

// An Atlassian account's email and API token (id.atlassian.com → Security → API tokens): the client sees what the
// account sees. Both empty = Confluence isn't set up; the pages become the user's tasks then. The token is only here
// (.env); the site and the email are the defaults of Settings → Azure DevOps → Confluence.
public sealed class ConfluenceOptions
{
    public const string Section = "Confluence";

    public string Email { get; set; } = "";

    public string ApiToken { get; set; } = "";

    public string Site { get; set; } = "";

    public bool IsConfigured => !string.IsNullOrWhiteSpace(Email) && !string.IsNullOrWhiteSpace(ApiToken) && Uri.TryCreate(Site, UriKind.Absolute, out var site) && site.Scheme == "https" && site.UserInfo.Length == 0;

    // What Settings saved wins over the env default; a value never saved (or saved empty) leaves the env one.
    public ConfluenceOptions With(OperationsSettings saved) => new()
    {
        Email = Saved(saved.ConfluenceEmail) ?? Email,
        ApiToken = ApiToken,
        Site = Saved(saved.ConfluenceSite) ?? Site,
    };

    private static string? Saved(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}
