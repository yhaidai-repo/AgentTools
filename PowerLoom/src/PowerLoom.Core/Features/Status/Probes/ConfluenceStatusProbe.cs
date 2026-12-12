using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Status.Probes;

// Whether Confluence pages can be fetched for at least one vault: a vault's own Confluence settings (key
// `vault:<name>:confluence`), else the fallback of a vault that never saved its own. The Confluence library writes the
// fallback's env defaults at start (config key `confluence`: email, site, tokenSet; the token itself stays in .env), and
// the site and account the old global Settings saved (key `operations`) win over them.
public sealed class ConfluenceStatusProbe(PowerLoomDbContext db)
{
    private const string StatusKey = "confluence";

    public async Task<bool> IsConfiguredAsync(CancellationToken cancellation)
    {
        var fallback = await ReadFallbackAsync(cancellation);
        var vaults = await db.Vaults.AsNoTracking().Where(vault => vault.RemovedAt == null).Select(vault => vault.Name).ToListAsync(cancellation);
        var rows = await VaultSettingRows.ReadAsync(db, vaults, [VaultConfluence.Key], cancellation);

        return vaults.Any(vault => SettingsOf(vault, rows, fallback).IsActive);
    }

    private static ConfluenceSettings SettingsOf(string vault, Dictionary<string, string> rows, ConfluenceSettings fallback)
    {
        return VaultSettingRows.Parse<ConfluenceSettings>(rows, vault, VaultConfluence.Key) ?? fallback;
    }

    // Only whether the token is set is known here; the placeholder stands for it.
    private async Task<ConfluenceSettings> ReadFallbackAsync(CancellationToken cancellation)
    {
        var status = await GlobalSettings.ReadRawAsync(db, StatusKey, cancellation);

        if (status is null)
            return new ConfluenceSettings();

        var saved = await LegacyConfluenceDefaults.ReadAsync(db, cancellation);
        using var document = JsonDocument.Parse(status);
        var root = document.RootElement;

        return new ConfluenceSettings
        {
            Enabled = true,
            Email = FirstText(saved.ConfluenceEmail, TextOf(root, "email")),
            Site = FirstText(saved.ConfluenceSite, TextOf(root, "site")),
            ApiToken = IsTokenSet(root) ? "set" : "",
        };
    }

    private static bool IsTokenSet(JsonElement root) => root.TryGetProperty("tokenSet", out var flag) && flag.ValueKind == JsonValueKind.True;

    private static string? TextOf(JsonElement root, string name) => root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string FirstText(string? saved, string? reported) => string.IsNullOrWhiteSpace(saved) ? reported?.Trim() ?? "" : saved.Trim();
}
