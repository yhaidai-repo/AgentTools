using System.Text.Json;
using System.Text.Json.Serialization;

namespace PowerLoom.MailIntegration.Features.Reports;

// A choice is exactly one of the enum's kebab-case names. The built-in enum converter also takes other casings and a
// comma list, which it combines into another value.
public sealed class ExactChoiceConverter<TChoice> : JsonConverter<TChoice>
    where TChoice : struct, Enum
{
    private static readonly Dictionary<TChoice, string> Names = Enum.GetValues<TChoice>().ToDictionary(choice => choice, choice => JsonNamingPolicy.KebabCaseLower.ConvertName(choice.ToString()));

    private static readonly Dictionary<string, TChoice> Choices = Names.ToDictionary(pair => pair.Value, pair => pair.Key, StringComparer.Ordinal);

    public override TChoice Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String && Choices.TryGetValue(reader.GetString()!, out var choice))
            return choice;

        throw new JsonException($"A choice must be one of: {string.Join(", ", Choices.Keys)}.");
    }

    public override void Write(Utf8JsonWriter writer, TChoice value, JsonSerializerOptions options) => writer.WriteStringValue(NameOf(value));

    public static string NameOf(TChoice choice) => Names[choice];
}
