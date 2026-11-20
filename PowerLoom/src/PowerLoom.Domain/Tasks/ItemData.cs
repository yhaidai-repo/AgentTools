using System.Text.Json;

namespace PowerLoom.Domain.Tasks;

// Reads values the agent-runner stores in an item's `data` (jsonb), e.g. `rerunAfter`, `dependsOn`, `blocking`.
public static class ItemData
{
    // A fact proposal question carries the proposed fact under this key of its data (FactProposalItem).
    public const string FactProposalKey = "fact";

    // Who made the task (TaskCreation writes it, a flow's first task too): a person (the task form, Create and run), a schedule's
    // tick, an agent or chat (task_create), or the flow engine. Only a person's tasks are ones a person started.
    public const string CreatedBy = "createdBy";
    public const string CreatedByUser = "user";
    public const string CreatedBySchedule = "schedule";
    public const string CreatedByAgent = "agent";

    public static bool? BoolOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        if (!document.RootElement.TryGetProperty(property, out var value))
            return null;

        return value.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => null,
        };
    }

    public static string? StringOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    public static int? IntOf(string? data, string property)
    {
        if (data is null)
            return null;

        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : null;
    }

    public static List<string> StringsOf(string? data, string property)
    {
        if (data is null)
            return [];

        using var document = JsonDocument.Parse(data);

        if (!document.RootElement.TryGetProperty(property, out var values) || values.ValueKind != JsonValueKind.Array)
            return [];

        return values.EnumerateArray().Where(value => value.ValueKind == JsonValueKind.String).Select(value => value.GetString()!).ToList();
    }
}
