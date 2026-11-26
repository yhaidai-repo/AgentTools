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

    // The model a task's data holds, as stored, for a copy of the task (a start over) or a step made for it to carry; null for a task without
    // one, and for one the reader (packages/core runModelOf) couldn't read either: a model with a name, and an effort only of the known ones.
    public static JsonElement? StoredIn(string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
            return null;

        using var document = JsonDocument.Parse(data);
        var root = document.RootElement;

        if (root.ValueKind != JsonValueKind.Object)
            return null;

        return root.TryGetProperty(Key, out var stored) && IsReadable(stored) ? stored.Clone() : null;
    }

    // The name of the model a task's data holds; null for a task without a readable one.
    public static string? ModelIn(string? data) => StoredIn(data) is { } stored ? stored.GetProperty("model").GetString() : null;

    private static bool IsReadable(JsonElement stored)
    {
        if (stored.ValueKind != JsonValueKind.Object || !HasText(stored, "model"))
            return false;

        return !stored.TryGetProperty("effort", out var effort) || (effort.ValueKind == JsonValueKind.String && Efforts.Contains(effort.GetString()));
    }

    private static bool HasText(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString());
}
