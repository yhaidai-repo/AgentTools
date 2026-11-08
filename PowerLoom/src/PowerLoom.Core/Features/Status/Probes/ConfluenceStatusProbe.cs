using System.Text.Json;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Status.Probes;

// Whether Confluence pages can be fetched. The Confluence library writes its env defaults at start (config key
// `confluence`: email, site, tokenSet; the token itself stays in .env); the site and account Settings saved (key
// `operations`) win over them, so a change counts without a restart.
public sealed class ConfluenceStatusProbe(PowerLoomDbContext db)
{
    private const string StatusKey = "confluence";

    public async Task<bool> IsConfiguredAsync(CancellationToken cancellation)
    {
        var status = await GlobalSettings.ReadRawAsync(db, StatusKey, cancellation);

        if (status is null)
            return false;

        var saved = await OperationsSettings.ReadAsync(db, cancellation);
        using var document = JsonDocument.Parse(status);
        var root = document.RootElement;

        return IsTokenSet(root) && HasText(saved.ConfluenceEmail ?? TextOf(root, "email")) && IsTrustedSite(saved.ConfluenceSite ?? TextOf(root, "site"));
    }

    private static bool IsTokenSet(JsonElement root) => root.TryGetProperty("tokenSet", out var flag) && flag.ValueKind == JsonValueKind.True;

    private static string? TextOf(JsonElement root, string name) => root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static bool HasText(string? value) => !string.IsNullOrWhiteSpace(value);

    private static bool IsTrustedSite(string? value) => Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var site) && site.Scheme == "https" && site.UserInfo.Length == 0;
}
