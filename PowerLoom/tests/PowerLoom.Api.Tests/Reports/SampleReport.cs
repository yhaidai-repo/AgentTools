using System.Text.Json;
using System.Text.Json.Nodes;

namespace PowerLoom.Api.Tests.Reports;

// A report as a chat posts it, valid unless a test changes it.
internal static class SampleReport
{
    public static JsonObject Json(string vault = PowerLoomHost.Vault)
    {
        return new JsonObject
        {
            ["vault"] = vault,
            ["actor"] = "chat",
            ["title"] = "The board stays empty",
            ["kind"] = "agent-misbehaviour",
            ["component"] = "web",
            ["severity"] = "major",
            ["whatIDid"] = "Opened the board.",
            ["expected"] = "The tasks show.",
            ["actual"] = "Nothing shows.",
            ["steps"] = new JsonArray("Open PowerLoom", "Open the board"),
            ["frequency"] = "always",
            ["workaround"] = "Reload the page.",
            ["diagnostics"] = new JsonObject { ["errors"] = new JsonArray("one", "two"), ["status"] = new JsonObject { ["database"] = "ok", ["runner"] = "ok" } },
        };
    }

    public static string Text(Action<JsonObject>? change = null)
    {
        var report = Json();

        change?.Invoke(report);

        return report.ToJsonString(JsonSerializerOptions.Web);
    }
}
