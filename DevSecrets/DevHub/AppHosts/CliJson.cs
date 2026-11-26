using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DevSecrets.DevHub.AppHosts;

// The CLI can print a banner or progress lines around the JSON body.
internal static class CliJson
{
    public static JsonNode? ValueIn(string output, char opening)
    {
        var start = output.IndexOf(opening);

        if (start < 0)
            return null;

        try
        {
            var reader = new Utf8JsonReader(Encoding.UTF8.GetBytes(output[start..]));

            return JsonNode.Parse(ref reader);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string? Text(JsonObject node, string property) => node[property] is JsonValue value ? value.ToString() : null;
}
