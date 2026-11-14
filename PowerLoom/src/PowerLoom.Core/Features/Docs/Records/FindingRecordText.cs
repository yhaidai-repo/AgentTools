using PowerLoom.Features.Docs.Records.Models;

namespace PowerLoom.Features.Docs.Records;

// The register record's text: what was found, then the finding template's other parts (impact, suggested action, evidence)
// that the finding carries, so submitting it to the register drops none of them. A finding without them gives its text as it was.
public static class FindingRecordText
{
    public static string Of(string text, FindingData data)
    {
        var parts = new List<string> { text };

        AddPart(parts, "Impact", data.Impact);
        AddPart(parts, "Suggested action", data.Action);
        AddPart(parts, "Evidence", string.Join(", ", (data.Evidence ?? []).Where(entry => !string.IsNullOrWhiteSpace(entry))));

        return string.Join("\n\n", parts.Where(part => part.Length > 0));
    }

    private static void AddPart(List<string> parts, string label, string? value)
    {
        if (!string.IsNullOrWhiteSpace(value))
            parts.Add($"**{label}:** {value.Trim()}");
    }
}
