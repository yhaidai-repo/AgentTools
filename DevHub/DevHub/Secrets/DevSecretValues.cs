using DevSecrets.DevHub.Config;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DevSecrets.DevHub.Secrets;

// The dev-secrets values DevHub hands out with its token: names for an agent, one value for PowerLoom to type into its
// browser, and the redaction list PowerLoom's browser replaces in every answer (user decision 2026-10-30: the browser
// moved to PowerLoom, the secrets stay here).
public sealed partial class DevSecretValues(DevSecretsFiles files)
{
    private const string LocalValuesFile = "local";
    private const string RemoteValuesFile = "dev";
    private const int MinRedactedLength = 4;

    // DevHub's own token: whoever holds it reaches every value and the stack's dashboard, so no agent gets it; it is still
    // redacted.
    private const string HubTokenName = "dev-hub-token";

    public string? Resolve(string valueName)
    {
        var values = AllValues();

        return IsHandedOut(valueName) && values.TryGetValue(valueName, out var value) ? value : null;
    }

    // The names an agent may use (never the values): for typing and http_request placeholders.
    public string[] Names() => AllValues().Keys.Where(IsHandedOut).Order(StringComparer.Ordinal).ToArray();

    // Every value worth redacting. Not the URLs (<app>-url, -url-2): an agent must see where a page is, and an address
    // is no secret. Shorter values would turn ordinary words into <secret>.
    public string[] RedactionValues() =>
        AllValues().Where(pair => pair.Value.Length >= MinRedactedLength && !IsUrlValue(pair.Key)).Select(pair => pair.Value).Distinct(StringComparer.Ordinal).ToArray();

    // Local values first (they extend dev), then dev.
    public Dictionary<string, string> AllValues()
    {
        var values = new Dictionary<string, string>(StringComparer.Ordinal);

        foreach (var file in new[] { RemoteValuesFile, LocalValuesFile })
            AddValues(values, files.ReadValues(file));

        return values;
    }

    private static void AddValues(Dictionary<string, string> values, JsonObject? json)
    {
        if (json is null)
            return;

        foreach (var (key, node) in json)
        {
            if (key != DevSecretsFiles.ExtendsKey && node is JsonValue value && value.TryGetValue<string>(out var text) && text.Length > 0)
                values[key] = text;
        }
    }

    private static bool IsHandedOut(string name) => name != HubTokenName;

    private static bool IsUrlValue(string key) => UrlValueName().IsMatch(key);

    [GeneratedRegex("-url(-[0-9]+)?$")]
    private static partial Regex UrlValueName();
}
