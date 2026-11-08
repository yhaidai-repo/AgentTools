namespace PowerLoom.SqlIntegration.Features.LocalSql;

// PowerLoom's sandbox service as the API reaches it (compose: Sandbox__Url, Sandbox__Token = SANDBOX_URL, SANDBOX_TOKEN).
public sealed class SandboxServiceOptions
{
    public const string Section = "Sandbox";

    public string Url { get; set; } = "";

    public string Token { get; set; } = "";

    public bool IsConfigured => IsHttpUrl(Url) && !string.IsNullOrWhiteSpace(Token);

    private static bool IsHttpUrl(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
}
