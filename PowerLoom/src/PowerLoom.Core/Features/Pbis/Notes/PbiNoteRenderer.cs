using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Pbis.Notes.Templating;
using PowerLoom.Features.Pbis.Notes.Templating.Models;
using PowerLoom.Domain.Pbis;
using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Features.Pbis.Notes;

// Frontmatter is always written by the app so metadata stays uniform; the body comes from the user's template.
// `regions` fills generated regions (refinement, items) with pipeline content.
public static class PbiNoteRenderer
{
    private const string EmptyText = "_Empty._";
    private const string NoCommentsText = "_None._";

    // A bug has its own template, so a vault can lay bugs out differently from PBIs.
    public static string TemplateFor(NoteTemplateSet templates, PbiNote note)
    {
        return note.Type.Equals(BugRule.ReportedType, StringComparison.OrdinalIgnoreCase) ? templates.Bug : templates.Pbi;
    }

    public static string Render(string template, PbiNote note, string notesSection, IReadOnlyDictionary<string, string> regions)
    {
        // A template edited on Windows has CRLF line endings; the note is written with LF throughout.
        // Locate the template's boundary before expanding external Markdown, which may itself have ## Notes.
        var body = NoteText.ReplaceRegions(NoteTemplate.Fill(NotesSection.Before(template.ReplaceLineEndings("\n")), Placeholders(note)), regions);
        var generated = $"{Frontmatter(note)}\n\n{body.TrimEnd()}\n\n{ExtraFieldsSection(note.ExtraFieldsMd)}{DiscussionSection(note.DiscussionMd)}";

        return NotesSection.Append(generated, notesSection);
    }

    // Like the discussion, written by the app. One section for all the team's fields: a field called Notes must not
    // become a `## Notes` heading, which starts the user's own section.
    private static string ExtraFieldsSection(string? extraFieldsMd)
    {
        if (string.IsNullOrEmpty(extraFieldsMd))
            return "";

        return $"## More from Azure DevOps\n\n{extraFieldsMd}\n\n";
    }

    // Written by the app like the frontmatter, not by the template, so it also reaches vaults whose template predates it.
    private static string DiscussionSection(string? discussionMd)
    {
        if (discussionMd is null)
            return "";

        var text = discussionMd.Length == 0 ? NoCommentsText : discussionMd;

        return $"## Discussion\n\n{text}\n\n";
    }

    private static Dictionary<string, string> Placeholders(PbiNote note)
    {
        return new Dictionary<string, string>
        {
            ["id"] = BacklogPaths.PbiNoteName(note.AdoId),
            ["ado_id"] = note.AdoId.ToString(),
            ["title"] = note.Title,
            ["ado_url"] = note.AdoUrl,
            ["ado_type"] = note.Type,
            ["ado_state"] = note.AdoState,
            ["status"] = note.PipelineStatus,
            ["iteration"] = note.IterationPath ?? NoteText.Empty,
            ["area"] = note.AreaPath ?? NoteText.Empty,
            ["assigned_to"] = note.AssignedTo ?? NoteText.Empty,
            ["priority"] = note.Priority?.ToString() ?? NoteText.Empty,
            ["tags"] = note.Tags.Count > 0 ? string.Join(", ", note.Tags) : NoteText.Empty,
            ["facts"] = Facts(note),
            ["description"] = string.IsNullOrEmpty(note.DescriptionMd) ? EmptyText : note.DescriptionMd,
            ["acceptance_criteria"] = string.IsNullOrEmpty(note.AcceptanceCriteriaMd) ? EmptyText : note.AcceptanceCriteriaMd,
            ["created"] = NoteText.IsoDate(note.Created),
            ["updated"] = NoteText.IsoDate(note.Updated),
        };
    }

    // The header line: only what the work item has, each with its label, so a missing field takes no room.
    private static string Facts(PbiNote note)
    {
        var source = string.IsNullOrEmpty(note.AdoUrl) ? null : $"[{note.AdoId}]({note.AdoUrl})";
        var parts = new (string Label, string? Value)[]
        {
            ("Type", note.Type),
            ("State", note.AdoState),
            ("Sprint", note.IterationPath),
            ("Area", note.AreaPath),
            ("Assigned to", note.AssignedTo),
            ("Priority", note.Priority?.ToString()),
            ("Tags", note.Tags.Count > 0 ? string.Join(", ", note.Tags) : null),
            ("Azure DevOps", source),
        };

        return string.Join(" · ", parts.Where(part => !string.IsNullOrWhiteSpace(part.Value)).Select(part => $"{part.Label}: {part.Value}"));
    }

    private static string Frontmatter(PbiNote note)
    {
        var name = BacklogPaths.PbiNoteName(note.AdoId);
        var parent = note.ParentId is null ? null : $"[[{BacklogPaths.PbiNoteName(note.ParentId.Value)}]]";

        return NoteText.Frontmatter(
        [
            ("id", name),
            ("type", "pbi"),
            ("title", note.Title),
            ("status", note.PipelineStatus),
            ("ado_id", note.AdoId),
            ("ado_url", note.AdoUrl),
            ("ado_type", note.Type),
            ("ado_state", note.AdoState),
            ("iteration", note.IterationPath),
            ("priority", note.Priority),
            ("assigned_to", note.AssignedTo),
            ("created_by", "prepare"),
            ("created", NoteText.IsoDate(note.Created)),
            ("updated", NoteText.IsoDate(note.Updated)),
            ("parent", parent),
            ("tags", new[] { "powerloom", $"pbi-{note.AdoId}", "pbi" }),
            ("related", parent is null ? Array.Empty<string>() : [parent]),
        ]);
    }
}
