using System.Text.Json.Nodes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// One field of a form as an agent writes it, checked on its own: `id`, `label`, `kind`, `options` (choice kinds only),
// `required`, `default`. What spans fields (unique ids, one buttons field) is the form's to check.
public static class FormFieldParser
{
    public static Outcome<FormField> Parse(JsonNode? node, int position)
    {
        if (node is not JsonObject field)
            return Invalid(position, "is not an object");

        var id = StringOf(field, "id");
        var label = StringOf(field, "label")?.Trim();
        var kind = StringOf(field, "kind");
        var options = OptionsOf(field);
        var required = RequiredOf(field);
        var problem = ProblemOf(id, label, kind, options, required);

        if (problem is not null)
            return Invalid(position, problem);

        // A buttons field is the click that submits the form, so it always has to be answered.
        var parsed = new FormField(id!, label!, kind!, options!, required == true || kind == FieldKind.Buttons, field["default"]?.DeepClone());
        var defaultProblem = DefaultProblemOf(parsed);

        return defaultProblem is null ? Outcome<FormField>.Success(parsed) : Invalid(position, defaultProblem);
    }

    private static string? ProblemOf(string? id, string? label, string? kind, IReadOnlyList<string>? options, bool? required)
    {
        if (id is null || !FormLimits.IsValidId(id))
            return "needs an `id` of letters, digits, `-` and `_`, starting with a letter (at most 40)";

        if (string.IsNullOrEmpty(label) || label.Length > FormLimits.MaxLabel)
            return $"needs a `label` of 1 to {FormLimits.MaxLabel} characters";

        if (kind is null || !FieldKind.All.Contains(kind))
            return $"has the kind `{kind}`; use {string.Join(", ", FieldKind.All)}";

        if (required is null)
            return "has a `required` that is not true or false";

        return OptionsProblemOf(kind, options);
    }

    private static string? OptionsProblemOf(string kind, IReadOnlyList<string>? options)
    {
        if (options is null)
            return "has `options` that are not a list of texts";

        if (!FieldKind.IsChoice(kind))
            return options.Count == 0 ? null : $"is a {kind}: it takes no `options`";

        var max = kind == FieldKind.Buttons ? FormLimits.MaxButtons : FormLimits.MaxOptions;

        if (options.Count < FormLimits.MinOptions || options.Count > max)
            return $"is a {kind}: give {FormLimits.MinOptions} to {max} `options`";

        if (options.Any(option => option.Length == 0 || option.Length > FormLimits.MaxOption) || options.Distinct().Count() != options.Count)
            return $"has `options` that are empty, longer than {FormLimits.MaxOption} characters or repeated";

        return null;
    }

    private static string? DefaultProblemOf(FormField field)
    {
        if (field.Default is null)
            return null;

        if (field.Kind == FieldKind.Buttons)
            return "is a buttons field: a click is its answer, so it has no `default`";

        return FieldValues.Normalize(field, field.Default).Ok ? null : "has a `default` that does not fit its kind";
    }

    private static string? StringOf(JsonObject field, string name) => field[name] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static IReadOnlyList<string>? OptionsOf(JsonObject field)
    {
        if (field["options"] is null)
            return [];

        if (field["options"] is not JsonArray array)
            return null;

        var texts = array.Select(item => item is JsonValue value && value.TryGetValue<string>(out var text) ? text.Trim() : null).ToList();

        return texts.Any(text => text is null) ? null : texts.Select(text => text!).ToList();
    }

    private static bool? RequiredOf(JsonObject field)
    {
        if (field["required"] is null)
            return false;

        return field["required"] is JsonValue value && value.TryGetValue<bool>(out var flag) ? flag : null;
    }

    private static Outcome<FormField> Invalid(int position, string reason) => Outcome<FormField>.Failure(Problem.Invalid($"Form field {position + 1} {reason}."));
}
