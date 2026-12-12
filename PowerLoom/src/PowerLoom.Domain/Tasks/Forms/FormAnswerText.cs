using System.Text.RegularExpressions;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// An answer as text. `Resolution` is what the item's resolution column holds, in the format the readers of a human task's
// answers rely on (`### <n>. <label>`, a blank line, the value; HandoffGates.FirstAnswerOf reads step 1 of a review);
// `Lines` is what a note and the next run's context show: `label → value`.
public static partial class FormAnswerText
{
    public const string CommentLabel = "Comment";

    public static string? Resolution(AnswerForm form, FormAnswer answer)
    {
        var fields = form.Fields.Select((field, index) => (field, index)).Where(entry => answer.Values.ContainsKey(entry.field.Id));
        var parts = fields.Select(entry => $"### {entry.index + 1}. {entry.field.Label}\n\n{FencedIfJson(Value(entry.field, answer))}").ToList();

        if (answer.Comment is not null)
            parts.Add($"### Note\n\n{answer.Comment}");

        return parts.Count > 0 ? string.Join("\n\n", parts) : null;
    }

    public static IReadOnlyList<string> Lines(AnswerForm form, FormAnswer answer)
    {
        var lines = form.Fields.Where(field => answer.Values.ContainsKey(field.Id)).Select(field => Line(field.Label, Value(field, answer))).ToList();

        if (answer.Comment is not null)
            lines.Add(Line(CommentLabel, answer.Comment));

        return lines;
    }

    // A value of several lines (pasted results) continues under its label, indented so the list stays one list.
    public static string Line(string label, string value) => $"- {label} → {value.Trim().ReplaceLineEndings("\n").Replace("\n", "\n  ")}";

    private static string Value(FormField field, FormAnswer answer)
    {
        var value = answer.Values[field.Id]!;

        return FormAnswers.IsOther(field, value) ? FormAnswers.OtherText : FieldValues.Display(field, value);
    }

    private static string FencedIfJson(string text) => LooksLikeJson(text) ? $"```json\n{text}\n```" : text;

    private static bool LooksLikeJson(string text) => WrappedJson().IsMatch(text) && !text.Contains("```", StringComparison.Ordinal);

    [GeneratedRegex(@"^[\[{][\s\S]*[\]}]$")]
    private static partial Regex WrappedJson();
}
