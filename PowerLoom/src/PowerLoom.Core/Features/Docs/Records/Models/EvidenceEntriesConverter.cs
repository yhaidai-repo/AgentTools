using System.Text.Json;
using System.Text.Json.Serialization;

namespace PowerLoom.Features.Docs.Records.Models;

public sealed class EvidenceEntriesConverter : JsonConverter<string[]>
{
    public override string[]? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        var entries = JsonSerializer.Deserialize<JsonElement>(ref reader, options);

        if (entries.ValueKind != JsonValueKind.Array)
            throw new JsonException("Evidence must be an array.");

        return entries.EnumerateArray().Select(EntryText).Where(text => text.Length > 0).ToArray();
    }

    public override void Write(Utf8JsonWriter writer, string[] value, JsonSerializerOptions options)
    {
        writer.WriteStartArray();

        foreach (var entry in value)
            writer.WriteStringValue(entry);

        writer.WriteEndArray();
    }

    private static string EntryText(JsonElement entry)
    {
        if (entry.ValueKind == JsonValueKind.String)
            return entry.GetString() ?? "";

        if (entry.ValueKind != JsonValueKind.Object)
            return "";

        var reference = StringProperty(entry, "ref");
        var note = StringProperty(entry, "note");

        return reference.Length > 0 && note.Length > 0 ? $"{reference}: {note}" : reference.Length > 0 ? reference : note;
    }

    private static string StringProperty(JsonElement entry, string name)
    {
        var found = entry.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String;

        return found ? value.GetString() ?? "" : "";
    }
}
