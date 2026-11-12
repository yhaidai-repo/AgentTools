using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;
using PowerLoom.Features.Pbis.Notes.Models;

namespace PowerLoom.Features.Pbis.Notes;

// The `## Answer` of an item note: what to answer while the item is open, and what was answered once it is closed:
// `label → value` per field of a form, then the comment; an item without a form shows the text that closed it.
public static class ItemNoteAnswer
{
    private const string OpenHint = "_Answer in PowerLoom._";

    public static string Of(ItemNote item)
    {
        var data = item.Data?.GetRawText();
        var form = AnswerForms.Has(data) ? AnswerForms.Read(data).Value : null;

        return item.Status == "open" ? Open(form) : Closed(item, form, ItemAnswers.Read(data));
    }

    private static string Open(AnswerForm? form)
    {
        var fields = ItemNoteDetails.FormSummary(form);

        return fields.Length > 0 ? $"{OpenHint}\n\n{fields}" : OpenHint;
    }

    private static string Closed(ItemNote item, AnswerForm? form, FormAnswer? answer)
    {
        var lines = form is null || answer is null ? [] : FormAnswerText.Lines(form, answer);
        var parts = new List<string> { Closing(item, answer), lines.Count > 0 ? string.Join("\n", lines) : Fallback(item) };

        parts.AddRange(item.Attachments.Select(name => $"- [[{name}]]"));

        return string.Join("\n\n", parts.Where(part => part.Length > 0));
    }

    // `done` or `answered`, and who closed it and when when the answer is stored with the item.
    private static string Closing(ItemNote item, FormAnswer? answer)
    {
        return answer is null ? item.Status : $"{item.Status} · {answer.By} · {NoteText.IsoDate(answer.At)}";
    }

    private static string Fallback(ItemNote item) => string.IsNullOrWhiteSpace(item.Resolution) ? "" : item.Resolution;
}
