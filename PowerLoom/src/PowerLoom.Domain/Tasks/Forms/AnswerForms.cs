using System.Text.Json;
using System.Text.Json.Nodes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// The form an item carries in its `data`: `data.form.fields` for the items agents create with one, and for a human task
// from before forms (`data.steps`, each with a text answer) one text field per step, so those items answer the same way.
public static class AnswerForms
{
    public const string FormKey = "form";
    public const string StepsKey = "steps";
    public const string AnswerKey = "answer";

    private const string StepFieldPrefix = "step";

    // The item has steps and no form of its own, so each step is a text field (FromSteps).
    public static bool IsMadeOfSteps(string? data)
    {
        var root = RootOf(data);

        return root is not null && root[FormKey] is null && root[StepsKey] is JsonArray;
    }

    // A stored form that is not valid counts as none (as formOf in TS reads it): the item stays answerable with text instead of
    // refusing every answer.
    public static bool Has(string? data)
    {
        var root = RootOf(data);

        if (root is null)
            return false;

        return root[FormKey] is { } form ? Parse(form).Ok : root[StepsKey] is JsonArray;
    }

    // The form of an item that has one (Has); an invalid stored form is reported, never half-read.
    public static Outcome<AnswerForm> Read(string? data)
    {
        var root = RootOf(data);

        return root?[FormKey] is { } form ? Parse(form) : Outcome<AnswerForm>.Success(FromSteps(root?[StepsKey] as JsonArray ?? []));
    }

    // Checks a form that is about to be stored with an item (the data of a new human task, question or finding); no form is fine.
    public static Problem? ProblemOfNewItem(string? data)
    {
        var root = RootOf(data);

        if (root?[FormKey] is not { } form)
            return null;

        return Parse(form).Problem;
    }

    // A form as an agent declares it: `{ "fields": [...] }`. The create tools and the API check it with this.
    public static Outcome<AnswerForm> Parse(JsonNode? form)
    {
        if (form is not JsonObject declared || declared["fields"] is not JsonArray list)
            return Outcome<AnswerForm>.Failure(Problem.Invalid("A form is an object with a list of `fields`."));

        var parsed = list.Select(FormFieldParser.Parse).ToList();
        var failed = parsed.FirstOrDefault(field => !field.Ok);

        return failed is not null ? Outcome<AnswerForm>.Failure(failed.Problem!) : AcrossFields(parsed.Select(field => field.Value!).ToList());
    }

    private static Outcome<AnswerForm> AcrossFields(IReadOnlyList<FormField> fields)
    {
        var problem = AcrossFieldsProblem(fields);

        return problem is null ? Outcome<AnswerForm>.Success(new AnswerForm(fields)) : Outcome<AnswerForm>.Failure(Problem.Invalid(problem));
    }

    private static string? AcrossFieldsProblem(IReadOnlyList<FormField> fields)
    {
        if (fields.Count is 0 or > FormLimits.MaxFields)
            return $"A form has 1 to {FormLimits.MaxFields} fields.";

        if (fields.Select(field => field.Id).Distinct().Count() != fields.Count)
            return "The ids of a form's fields must be different.";

        // Answers are read back by label, so two fields with one label would be one answer to a reader.
        if (fields.Select(field => field.Label.ToLowerInvariant()).Distinct().Count() != fields.Count)
            return "The labels of a form's fields must be different.";

        return fields.Count(field => field.Kind == FieldKind.Buttons) > 1 ? "A form has at most one buttons field: it submits the form." : null;
    }

    // Today's steps, each answered with text (pasted results): `step1`, `step2`… in order, labelled with the step's action.
    private static AnswerForm FromSteps(JsonArray steps)
    {
        var labels = UniqueLabels(steps.Select(StepLabel).ToList());
        var fields = labels.Select((label, index) => new FormField($"{StepFieldPrefix}{index + 1}", label, FieldKind.Text, [], false, null));

        return new AnswerForm(fields.ToList());
    }

    // Two steps can start with the same words (or the same 120 characters): the later ones get " (2)", " (3)", so no answer hides another.
    private static List<string> UniqueLabels(IReadOnlyList<string> labels)
    {
        var seen = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

        return labels.Select(label => Numbered(label, Occurrence(seen, label))).ToList();
    }

    private static int Occurrence(Dictionary<string, int> seen, string label)
    {
        seen[label] = seen.GetValueOrDefault(label) + 1;

        return seen[label];
    }

    private static string Numbered(string label, int occurrence)
    {
        var suffix = $" ({occurrence})";

        return occurrence == 1 ? label : $"{label[..Math.Min(label.Length, FormLimits.MaxLabel - suffix.Length)]}{suffix}";
    }

    private static string StepLabel(JsonNode? step, int index)
    {
        var action = step is JsonObject entry && entry["action"] is JsonValue value && value.TryGetValue<string>(out var text) ? text.Trim() : "";

        return action.Length > 0 ? action[..Math.Min(action.Length, FormLimits.MaxLabel)] : $"Step {index + 1}";
    }

    private static JsonObject? RootOf(string? data)
    {
        if (string.IsNullOrWhiteSpace(data))
            return null;

        try
        {
            return JsonNode.Parse(data) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
