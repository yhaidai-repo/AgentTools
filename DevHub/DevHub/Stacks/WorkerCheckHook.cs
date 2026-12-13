using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.Stacks;

// Whether a resource of the manifest has the worker check (hooks/Assert-WorkerConfig.ps1) among its after-start hooks.
public static class WorkerCheckHook
{
    public const string Script = "Assert-WorkerConfig.ps1";

    public static bool IsConfigured(JsonObject manifest, JsonObject resource) =>
        AfterStartNames(resource).Any(name => RunsScript(manifest, name));

    private static IEnumerable<string> AfterStartNames(JsonObject resource) =>
        (resource["hooks"]?["afterStart"] as JsonArray ?? []).Select(NameOf).OfType<string>();

    // A hook is named by a string, or by {"name": ..., "path": ...}.
    private static string? NameOf(JsonNode? reference) =>
        reference is JsonValue ? reference.ToString() : reference?["name"]?.ToString();

    private static bool RunsScript(JsonObject manifest, string hook) =>
        (manifest["hooks"]?[hook]?["args"] as JsonArray ?? []).Any(argument => argument?.ToString().EndsWith(Script, StringComparison.OrdinalIgnoreCase) == true);
}
