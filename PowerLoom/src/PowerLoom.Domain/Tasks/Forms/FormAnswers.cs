using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Domain.Tasks.Forms;

// A buttons field answered `Other` takes the comment as the answer (the "Other (use my comment)" button).
public static class FormAnswers
{
    public const string Other = "Other";

    public const string OtherText = "Other (own answer, in the comment)";

    public static bool IsOther(FormField field, JsonNode? value)
    {
        return field.Kind == FieldKind.Buttons && value is JsonValue single && single.TryGetValue<string>(out var choice) && choice == Other && !field.Options.Contains(Other);
    }
}
