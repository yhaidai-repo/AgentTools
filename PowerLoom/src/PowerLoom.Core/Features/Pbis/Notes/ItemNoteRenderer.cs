using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Features.Pbis.Notes.Templating.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Pbis.Notes;

// An item's note: the frontmatter, then the body from the vault's `task` template (an action task, an old research result),
// `human-task`, `question` or `finding` template (the items for a person, which carry an answer form).
public static class ItemNoteRenderer
{
    private static readonly Dictionary<string, string> NoteTypes = new()
    {
        [ItemKinds.Research] = "research-task",
        [ItemKinds.Planning] = "planning-task",
        [ItemKinds.Design] = "design-task",
        [ItemKinds.Human] = "human-task",
        [ItemKinds.Question] = "question",
        [ItemKinds.ResearchResult] = "research-result",
    };

    public static string Render(NoteTemplateSet templates, ItemNote item, string notesSection)
    {
        var body = NoteTemplate.Fill(NotesSection.Before(TemplateOf(templates, item).ReplaceLineEndings("\n")), Placeholders(item));
        var generated = $"{Frontmatter(item)}\n\n{body.TrimEnd()}";

        return NotesSection.Append(generated, notesSection);
    }

    private static string TemplateOf(NoteTemplateSet templates, ItemNote item)
    {
        return item.Kind switch
        {
            ItemKinds.Question => templates.Question,
            ItemKinds.Finding => templates.Finding,
            ItemKinds.Human => templates.HumanTask,
            _ => templates.Task,
        };
    }

    private static bool IsForPerson(ItemNote item) => item.Kind is ItemKinds.Human or ItemKinds.Question or ItemKinds.Finding;

    private static Dictionary<string, string> Placeholders(ItemNote item)
    {
        var isResult = item.Kind == ItemKinds.ResearchResult;

        var placeholders = new Dictionary<string, string>
        {
            ["id"] = item.Id,
            ["title"] = item.Title,
            ["kind"] = ItemNoteDetails.KindLabel(item.Kind),
            ["action"] = item.Kind,
            ["pbi"] = item.AdoId == 0 ? NoteText.Empty : $"[[{BacklogPaths.PbiNoteName(item.AdoId)}]]",
            ["parent"] = item.ParentId is null ? "" : $"[[{item.ParentId}]]",
            ["status"] = item.Status,
            ["assignee"] = item.Assignee,
            ["body"] = isResult ? "" : item.Body ?? "",
            ["goal"] = ItemNoteData.Text(item, "goal"),
            ["details"] = Details(item),
            ["answer"] = IsForPerson(item) ? ItemNoteAnswer.Of(item) : "",
        };

        return placeholders.Concat(ItemNoteSections.Of(item)).ToDictionary(entry => entry.Key, entry => entry.Value);
    }

    private static string Details(ItemNote item)
    {
        if (item.Kind == ItemKinds.ResearchResult)
            return ItemNoteDetails.ResearchResult(item);

        return IsForPerson(item) ? ItemNoteDetails.ForPerson(item) : "";
    }

    private static string Frontmatter(ItemNote item)
    {
        var pbi = item.AdoId == 0 ? null : $"[[{BacklogPaths.PbiNoteName(item.AdoId)}]]";
        var noteType = NoteTypes.GetValueOrDefault(item.Kind, item.Kind);

        return NoteText.Frontmatter(
        [
            ("id", item.Id),
            ("type", noteType),
            ("title", item.Title),
            ("status", item.Status),
            ("pbi", pbi),
            ("parent", item.ParentId is null ? null : $"[[{item.ParentId}]]"),
            ("assignee", item.Assignee),
            ("run", item.RunId is null ? null : $"RUN-{item.RunId}"),
            ("created_by", item.ParentId is null ? "agent:refinement" : "agent:research"),
            ("created", NoteText.IsoDate(item.Created)),
            ("updated", NoteText.IsoDate(item.Updated)),
            ("tags", pbi is null ? new[] { "powerloom", noteType } : new[] { "powerloom", $"pbi-{item.AdoId}", noteType }),
            ("related", pbi is null ? Array.Empty<string>() : new[] { pbi }),
        ]);
    }
}
