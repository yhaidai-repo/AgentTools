using System.Text.Json;

namespace PowerLoom.Persistence.Settings;

// A vault's Azure DevOps settings row, read as JSON because only the ADO library knows its settings type (keys
// `enabled`, `orgUrl`, `project`, `team`, `user`, `pat`). A vault's integration is active when it is enabled and complete.
public static class VaultAdo
{
    private const string Key = "ado";

    private static readonly string[] Required = ["orgUrl", "project", "team", "user", "pat"];

    public static async Task<(bool Enabled, bool Configured)> ReadAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        return Parse(await VaultSettings.ReadRawAsync(db, vault, Key, cancellation));
    }

    public static async Task<bool> IsActiveAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        var (enabled, configured) = await ReadAsync(db, vault, cancellation);

        return enabled && configured;
    }

    private static (bool Enabled, bool Configured) Parse(string? json)
    {
        if (json is null)
            return (false, false);

        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        var enabled = root.TryGetProperty("enabled", out var flag) && flag.ValueKind == JsonValueKind.True;
        var configured = Required.All(key => root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString()));

        return (enabled, configured);
    }
}
