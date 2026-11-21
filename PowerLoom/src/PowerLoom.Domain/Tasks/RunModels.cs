using System.Text.Json;
using System.Text.Json.Serialization;
using PowerLoom.Domain.Tasks.Models;

namespace PowerLoom.Domain.Tasks;

// The model a task carries in `data.runModel` (packages/core runModel.ts reads it): the key, the efforts it may hold, the check of
// a caller's choice and its JSON.
public static class RunModels
{
    public const string Key = "runModel";

    private static readonly string[] Efforts = ["low", "medium", "high", "xhigh", "max"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    public static RunModel? Of(string? model, string? effort) => string.IsNullOrWhiteSpace(model) ? null : new RunModel(model.Trim(), string.IsNullOrWhiteSpace(effort) ? null : effort.Trim());

    public static string? ProblemOf(string? model, string? effort)
    {
        if (string.IsNullOrWhiteSpace(model))
            return string.IsNullOrWhiteSpace(effort) ? null : "An effort belongs to a model: set the model with it.";

        return string.IsNullOrWhiteSpace(effort) || Efforts.Contains(effort.Trim()) ? null : $"Effort \"{effort}\" isn't one of: {string.Join(", ", Efforts)}.";
    }

    public static JsonElement ToElement(RunModel model) => JsonSerializer.SerializeToElement(model, Json);

    // The model a task's data holds, as stored, for a copy of the task (a start over) to carry; null for a task without one.
    public static JsonElement? StoredIn(string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
            return null;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(Key, out var stored) && stored.ValueKind == JsonValueKind.Object ? stored.Clone() : null;
    }
}
