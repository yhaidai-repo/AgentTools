using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Domain.Tasks;

// The checklist and decisions a task keeps, under `coordination` in its data (packages/core coordinationRecordOf reads them); the
// rest of the data is left as it is. They go with the task, and a claim of it by another flow execution drops them
// (FlowTaskData.KeysDroppedByClaim).
public static class CoordinationData
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static CoordinationRecord Of(string? data)
    {
        var stored = JsonNode.Parse(data ?? "{}")?[ItemData.CoordinationKey];

        return stored?.Deserialize<CoordinationRecord>(Json) ?? CoordinationRecord.Empty;
    }

    // Every write is a new revision, which the execution page compares to draw the record again.
    public static string With(string? data, CoordinationRecord record)
    {
        var node = JsonNode.Parse(data ?? "{}")?.AsObject() ?? new JsonObject();

        node[ItemData.CoordinationKey] = JsonSerializer.SerializeToNode(record with { Revision = record.Revision + 1 }, Json);

        return node.ToJsonString(Json);
    }
}
