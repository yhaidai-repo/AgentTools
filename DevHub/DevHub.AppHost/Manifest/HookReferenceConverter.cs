using System.Text.Json;
using System.Text.Json.Serialization;
using DevHub.AppHost.Models;

namespace DevHub.AppHost.Manifest;

// A hook reference is its name, or {"name": ..., "path": ...}.
internal sealed class HookReferenceConverter : JsonConverter<HookReference>
{
    public override HookReference Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String)
        {
            return new HookReference { Name = reader.GetString() ?? "" };
        }

        using var document = JsonDocument.ParseValue(ref reader);

        return new HookReference
        {
            Name = Text(document.RootElement, "name") ?? "",
            Path = Text(document.RootElement, "path"),
        };
    }

    public override void Write(Utf8JsonWriter writer, HookReference value, JsonSerializerOptions options)
    {
        writer.WriteStartObject();
        writer.WriteString("name", value.Name);

        if (value.Path is not null)
        {
            writer.WriteString("path", value.Path);
        }

        writer.WriteEndObject();
    }

    private static string? Text(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
