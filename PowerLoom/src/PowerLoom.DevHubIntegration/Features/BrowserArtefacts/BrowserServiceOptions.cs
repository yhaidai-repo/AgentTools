namespace PowerLoom.DevHubIntegration.Features.BrowserArtefacts;

// PowerLoom's browser service as the API reaches it (compose: Browser__Url, Browser__Token = BROWSER_URL, BROWSER_TOKEN).
public sealed class BrowserServiceOptions
{
    public const string Section = "Browser";

    public string Url { get; set; } = "";

    public string Token { get; set; } = "";

    // POWERLOOM_OWNER_PREFIX of this stack (compose: Browser__OwnerPrefix); empty for the live stack.
    public string OwnerPrefix { get; set; } = "";

    public bool IsConfigured => Uri.TryCreate(Url, UriKind.Absolute, out _) && !string.IsNullOrWhiteSpace(Token);
}
