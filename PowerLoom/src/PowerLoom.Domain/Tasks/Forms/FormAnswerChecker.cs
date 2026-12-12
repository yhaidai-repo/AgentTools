using System.Text.Json.Nodes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// Checks a person's answers against the item's form when it is closed: every id belongs to a field, every value fits its
// kind, every required field has one. A field left out takes its default; a buttons field is the click that submits the
// form, so it is always required. The comment is the form's optional free text.
public static class FormAnswerChecker
{
    public static Outcome<FormAnswer> Check(AnswerForm form, JsonObject? answers, string? comment, string by, DateTime at)
    {
        var unknown = (answers?.Select(entry => entry.Key) ?? []).FirstOrDefault(id => form.Fields.All(field => field.Id != id));

        if (unknown is not null)
            return Failure($"\"{unknown}\" is not a field of this form; use {string.Join(", ", form.Fields.Select(field => field.Id))}.");

        var text = comment?.Trim();

        if (text is { Length: > FormLimits.MaxCommentChars })
            return Failure($"The comment is longer than {FormLimits.MaxCommentChars} characters.");

        var usesOther = UsesOther(form, answers);

        if (usesOther && string.IsNullOrEmpty(text))
            return Failure("Write your answer in the comment to use Other.");

        var values = ValuesOf(form, answers, usesOther);

        return values.Ok ? Outcome<FormAnswer>.Success(new FormAnswer(values.Value, string.IsNullOrEmpty(text) ? null : text, by, at)) : Outcome<FormAnswer>.Failure(values.Problem);
    }

    // Whether the answers hold anything the person gave: a value for a field or a comment (a default alone is not an answer).
    public static bool IsEmpty(JsonObject? answers, string? comment) => string.IsNullOrWhiteSpace(comment) && !(answers?.Any(entry => FieldValues.IsFilled(entry.Value)) ?? false);

    private static bool UsesOther(AnswerForm form, JsonObject? answers) => form.Fields.Any(field => FormAnswers.IsOther(field, answers?[field.Id]));

    private static Outcome<JsonObject> ValuesOf(AnswerForm form, JsonObject? answers, bool usesOther)
    {
        var values = new JsonObject();
        var problem = form.Fields.Select(field => AddValue(values, field, answers?[field.Id], usesOther)).FirstOrDefault(found => found is not null);

        return problem is null ? Outcome<JsonObject>.Success(values) : Outcome<JsonObject>.Failure(problem);
    }

    // Adds the value to store for a field: the one given, else the default, else none; a required field without one is refused.
    private static Problem? AddValue(JsonObject values, FormField field, JsonNode? given, bool usesOther)
    {
        var chosen = given ?? field.Default?.DeepClone();
        var normalized = chosen is null ? null : FieldValues.Normalize(field, chosen);

        if (normalized is { Ok: false })
            return normalized.Problem;

        var value = normalized?.Value;

        if (!usesOther && IsRequired(field) && !IsSatisfied(field, value))
            return Problem.Invalid($"\"{field.Label}\" is required.");

        if (FieldValues.IsFilled(value))
            values[field.Id] = value;

        return null;
    }

    private static bool IsRequired(FormField field) => field.Required || field.Kind == FieldKind.Buttons;

    // A required checkbox is a confirmation, so it must be ticked; a required switch only needs an answer.
    private static bool IsSatisfied(FormField field, JsonNode? value)
    {
        if (field.Kind == FieldKind.Checkbox)
            return value is JsonValue flag && flag.TryGetValue<bool>(out var on) && on;

        return FieldValues.IsFilled(value);
    }

    private static Outcome<FormAnswer> Failure(string detail) => Outcome<FormAnswer>.Failure(Problem.Invalid(detail));
}
