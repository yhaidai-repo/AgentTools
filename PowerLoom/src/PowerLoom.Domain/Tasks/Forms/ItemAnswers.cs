using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks.Forms;

// The stored answer of an item: `data.answer` = { values: {fieldId: value}, comment, by, at }, next to the item's form.
public static class ItemAnswers
{
    public static void Store(LocalItem item, FormAnswer answer)
    {
        var root = RootOf(item.Data);

        root[AnswerForms.AnswerKey] = new JsonObject
        {
            ["values"] = answer.Values.DeepClone(),
            ["comment"] = answer.Comment,
            ["by"] = answer.By,
            ["at"] = answer.At.ToUniversalTime().ToString("O"),
        };

        item.Data = root.ToJsonString();
    }

    public static FormAnswer? Read(string? data)
    {
        var stored = RootOf(data)[AnswerForms.AnswerKey] as JsonObject;

        if (stored?["values"] is not JsonObject values)
            return null;

        return new FormAnswer(values, TextOf(stored, "comment"), TextOf(stored, "by") ?? "", DateTime.TryParse(TextOf(stored, "at"), null, System.Globalization.DateTimeStyles.RoundtripKind, out var at) ? at : default);
    }

    private static string? TextOf(JsonObject stored, string name) => stored[name] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static JsonObject RootOf(string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
            return new JsonObject();

        try
        {
            return JsonNode.Parse(data) as JsonObject ?? new JsonObject();
        }
        catch (JsonException)
        {
            return new JsonObject();
        }
    }
}
