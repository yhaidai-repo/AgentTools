using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Pbis.Notes;

// The sections of an item note that depend on what the item is: what a person is asked (human task, question, finding), or an
// old research result's findings. A section with nothing in it is left out.
public static class ItemNoteDetails
{
    public static string KindLabel(string kind)
    {
        return kind switch
        {
            ItemKinds.Question => "Question",
            ItemKinds.Finding => "Finding",
            _ => "Human task",
        };
    }

    public static string ForPerson(ItemNote item)
    {
        return item.Kind switch
        {
            ItemKinds.Question => Join(Section("Question", item.Body), Section("Why it matters", Present(item, "why")), Section("Options", Bullets(ItemNoteData.Strings(item, "options")))),
            ItemKinds.Finding => Join(Section("Finding", item.Body), Section("Default", Bullets(ItemNoteData.Strings(item, "default"))), Section("Options", Bullets(ItemNoteData.Strings(item, "options")))),
            _ => Section("Task", item.Body),
        };
    }

    public static string ResearchResult(ItemNote item)
    {
        var evidence = ItemNoteData.Objects(item, "evidence").Select(entry => $"- `{ItemNoteData.Property(entry, "location")}`: {ItemNoteData.Property(entry, "note")}");
        var docs = ItemNoteData.Objects(item, "relevantDocs").Select(doc => $"- `{ItemNoteData.Property(doc, "path")}`: {ItemNoteData.Property(doc, "why")}");
        var code = ItemNoteData.Objects(item, "codeRefs").Select(reference => $"- `{ItemNoteData.Property(reference, "location")}`: {ItemNoteData.Property(reference, "why")}");
        var commits = ItemNoteData.Commits(item).Select(commit => $"- {commit.Repo} @ `{commit.Sha[..Math.Min(commit.Sha.Length, 10)]}`");

        return Join(
            Section("Conclusion", item.Body),
            $"Confidence: **{ItemNoteData.Text(item, "confidence")}**",
            Section("Findings", Bullets(ItemNoteData.Strings(item, "findings").Select(finding => $"- {finding}"))),
            Section("Evidence", Bullets(evidence)),
            Section("For design: docs", Bullets(docs)),
            Section("For design: code", Bullets(code)),
            Section("Code version read", Bullets(commits)));
    }

    // The form of an open item, so whoever reads the note knows what the answer holds.
    public static string FormSummary(AnswerForm? form)
    {
        return form is null ? "" : string.Join("\n", form.Fields.Select(FieldSummary));
    }

    private static string FieldSummary(FormField field)
    {
        var options = field.Options.Count > 0 ? $": {string.Join(" / ", field.Options)}" : "";

        return $"- {field.Label} ({field.Kind}{options}){(field.Required ? ", required" : "")}";
    }

    private static string? Present(ItemNote item, string field)
    {
        var text = ItemNoteData.Text(item, field);

        return text == NoteText.Empty ? null : text;
    }

    private static string? Bullets(IEnumerable<string> lines)
    {
        var list = lines.Select(line => line.StartsWith("- ") ? line : $"- {line}").ToList();

        return list.Count > 0 ? string.Join("\n", list) : null;
    }

    private static string Section(string heading, string? text) => string.IsNullOrWhiteSpace(text) ? "" : $"## {heading}\n\n{text.Trim()}";

    private static string Join(params string[] parts) => string.Join("\n\n", parts.Where(part => part.Length > 0));
}
