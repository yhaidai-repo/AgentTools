using System.Text.Json;
using System.Text.Json.Nodes;

namespace PowerLoom.Domain.Tasks;

// Changes to the values the agent-runner keeps in an item's `data` (jsonb); the rest of the data is left as it is.
public static class ItemDataEdits
{
    private const string DependsOn = "dependsOn";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // The ids join data.dependsOn, each once, in the order they were named.
    public static string WithDependsOn(string? data, IEnumerable<string> ids)
    {
        var node = JsonNode.Parse(data ?? "{}")?.AsObject() ?? new JsonObject();
        var dependsOn = ItemData.StringsOf(data, DependsOn).Concat(ids).Distinct().ToList();

        node[DependsOn] = JsonSerializer.SerializeToNode(dependsOn, Json);

        return node.ToJsonString(Json);
    }
}
