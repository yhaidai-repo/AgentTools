using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Pbis.Notes;

// The placeholders of the `question`, `finding` and `human-task` templates: the short parts an agent gave (why it matters, options with the
// recommended one marked, impact, suggested action, evidence) and, for a question or human task, the hand-off package kept apart
// from the item's own text.
// An item from before these parts has none of them, so its template leaves their sections out and its body shows as it was.
public static class ItemNoteSections
{
    public static IReadOnlyDictionary<string, string> Of(ItemNote item)
    {
        return item.Kind switch
        {
            ItemKinds.Question => Question(item),
            ItemKinds.Finding => Finding(item),
            ItemKinds.Human => HumanTask(item),
            _ => new Dictionary<string, string>(),
        };
    }

    private static Dictionary<string, string> Question(ItemNote item)
    {
        return new Dictionary<string, string>
        {
            ["question"] = QuestionText(item),
            ["why"] = ItemNoteData.Text(item, "why"),
            ["options"] = Bullets(Options(item)),
            ["context"] = ItemNoteData.Text(item, "handoffContext"),
        };
    }

    // Part of the question's own text, so a vault's older question template shows it too.
    private static string QuestionText(ItemNote item)
    {
        var body = item.Body ?? "";

        return ItemNoteData.Text(item, ItemData.UserDecidesKey) == "true" ? $"{body}\n\n**You decide:** Auto doesn't answer this question." : body;
    }

    private static Dictionary<string, string> HumanTask(ItemNote item)
    {
        return new Dictionary<string, string> { ["context"] = ItemNoteData.Text(item, "handoffContext") };
    }

    private static Dictionary<string, string> Finding(ItemNote item)
    {
        return new Dictionary<string, string>
        {
            ["finding"] = item.Body ?? "",
            ["impact"] = ItemNoteData.Text(item, "impact"),
            ["suggested_action"] = ItemNoteData.Text(item, "action"),
            ["evidence"] = Bullets(ItemNoteData.Strings(item, "evidence")),
            ["default"] = Bullets(ItemNoteData.Strings(item, "default")),
            ["options"] = Bullets(ItemNoteData.Strings(item, "options")),
        };
    }

    private static IEnumerable<string> Options(ItemNote item)
    {
        var recommended = ItemNoteData.Text(item, "recommended");

        return ItemNoteData.Strings(item, "options").Select(option => option == recommended ? $"{option} (recommended)" : option);
    }

    private static string Bullets(IEnumerable<string> lines)
    {
        var list = lines.Select(line => line.StartsWith("- ") ? line : $"- {line}").ToList();

        return list.Count > 0 ? string.Join("\n", list) : "";
    }
}
