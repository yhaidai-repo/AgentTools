using System.Globalization;
using System.Text.Json.Nodes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// A value for a field, checked against its kind and returned in the shape it is stored in (and read in):
// select and buttons a string from the options, multiselect a list of them, switch and checkbox a flag, text a string, number a number.
public static class FieldValues
{
    public static Outcome<JsonNode> Normalize(FormField field, JsonNode? value)
    {
        return field.Kind switch
        {
            FieldKind.Select or FieldKind.Buttons => Choice(field, value),
            FieldKind.Multiselect => Choices(field, value),
            FieldKind.Switch or FieldKind.Checkbox => Flag(field, value),
            FieldKind.Number => Number(field, value),
            _ => Text(field, value),
        };
    }

    // Whether a value counts as answered: an empty text, an empty selection and a missing value do not.
    public static bool IsFilled(JsonNode? value)
    {
        return value switch
        {
            null => false,
            JsonArray list => list.Count > 0,
            JsonValue text when text.TryGetValue<string>(out var content) => !string.IsNullOrWhiteSpace(content),
            _ => true,
        };
    }

    // The value as text for a note or a resolution: the person's words, not JSON.
    public static string Display(FormField field, JsonNode value)
    {
        return value switch
        {
            JsonArray list => string.Join(", ", list.Select(item => item!.GetValue<string>())),
            JsonValue flag when flag.TryGetValue<bool>(out var on) => on ? "yes" : "no",
            JsonValue number when field.Kind == FieldKind.Number => number.GetValue<double>().ToString("0.###############", CultureInfo.InvariantCulture),
            JsonValue text => text.GetValue<string>(),
            _ => value.ToJsonString(),
        };
    }

    private static Outcome<JsonNode> Choice(FormField field, JsonNode? value)
    {
        if (value is not JsonValue single || !single.TryGetValue<string>(out var choice))
            return Wrong(field, "needs one of the options");

        if (FormAnswers.IsOther(field, value))
            return Outcome<JsonNode>.Success(JsonValue.Create(choice)!);

        return field.Options.Contains(choice) ? Outcome<JsonNode>.Success(JsonValue.Create(choice)!) : Wrong(field, $"has no option \"{choice}\"; use {string.Join(" / ", field.Options)}");
    }

    private static Outcome<JsonNode> Choices(FormField field, JsonNode? value)
    {
        var chosen = value is JsonArray array ? array.Select(item => item is JsonValue entry && entry.TryGetValue<string>(out var text) ? text : null).ToList() : null;

        if (chosen is null || chosen.Any(item => item is null))
            return Wrong(field, "needs a list of options");

        var unknown = chosen.Where(item => !field.Options.Contains(item!)).ToList();

        if (unknown.Count > 0)
            return Wrong(field, $"has no option \"{unknown[0]}\"; use {string.Join(" / ", field.Options)}");

        return Outcome<JsonNode>.Success(new JsonArray(field.Options.Where(option => chosen.Contains(option)).Select(option => (JsonNode)JsonValue.Create(option)!).ToArray()));
    }

    private static Outcome<JsonNode> Flag(FormField field, JsonNode? value)
    {
        if (value is JsonValue flag && flag.TryGetValue<bool>(out var on))
            return Outcome<JsonNode>.Success(JsonValue.Create(on)!);

        return Wrong(field, "needs true or false");
    }

    private static Outcome<JsonNode> Number(FormField field, JsonNode? value)
    {
        if (value is JsonValue number && number.TryGetValue<double>(out var parsed) && double.IsFinite(parsed))
            return Outcome<JsonNode>.Success(JsonValue.Create(parsed)!);

        return Wrong(field, "needs a number");
    }

    private static Outcome<JsonNode> Text(FormField field, JsonNode? value)
    {
        if (value is not JsonValue single || !single.TryGetValue<string>(out var text))
            return Wrong(field, "needs a text");

        return text.Length <= FormLimits.MaxTextChars ? Outcome<JsonNode>.Success(JsonValue.Create(text.Trim())!) : Wrong(field, $"is longer than {FormLimits.MaxTextChars} characters");
    }

    private static Outcome<JsonNode> Wrong(FormField field, string reason) => Outcome<JsonNode>.Failure(Problem.Invalid($"\"{field.Label}\" {reason}."));
}
