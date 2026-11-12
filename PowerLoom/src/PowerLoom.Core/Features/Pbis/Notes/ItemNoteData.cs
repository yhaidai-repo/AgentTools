using System.Text.Json;
using PowerLoom.Features.Pbis.Notes.Models;

namespace PowerLoom.Features.Pbis.Notes;

// Reads the values the agents store in an item's `data` for the item notes.
public static class ItemNoteData
{
    public static string Text(ItemNote item, string field)
    {
        if (item.Data is not { } data || !data.TryGetProperty(field, out var value) || value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return NoteText.Empty;

        return value.ValueKind == JsonValueKind.String ? value.GetString() ?? NoteText.Empty : value.GetRawText();
    }

    public static IEnumerable<string> Strings(ItemNote item, string field) => Elements(item, field).Select(element => element.ValueKind == JsonValueKind.String ? element.GetString() ?? "" : element.GetRawText());

    public static IEnumerable<JsonElement> Objects(ItemNote item, string field) => Elements(item, field).Where(element => element.ValueKind == JsonValueKind.Object);

    public static string Property(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

    public static IEnumerable<(string Repo, string Sha)> Commits(ItemNote item)
    {
        if (item.Data is not { } data || !data.TryGetProperty("commits", out var commits) || commits.ValueKind != JsonValueKind.Object)
            return [];

        return commits.EnumerateObject().Select(entry => (entry.Name, entry.Value.GetString() ?? "")).ToList();
    }

    private static IEnumerable<JsonElement> Elements(ItemNote item, string field)
    {
        if (item.Data is not { } data || !data.TryGetProperty(field, out var value) || value.ValueKind != JsonValueKind.Array)
            return [];

        return value.EnumerateArray().ToList();
    }
}
