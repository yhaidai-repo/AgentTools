using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Features.Pbis.Notes;

public static class ResultNoteRenderer
{
    private const int TitleMax = 120;

    public static string Render(ResultNote note, string notesSection)
    {
        var pbi = note.AdoId == 0 ? null : $"[[{BacklogPaths.PbiNoteName(note.AdoId)}]]";
        var name = BacklogPaths.ResultNoteName(note.Id, note.RunId);
        var task = note.TaskId is null ? null : $"[[{note.TaskId}]]";

        return string.Join("\n\n",
        [
            NoteText.Frontmatter(
            [
                ("id", name),
                ("aliases", new[] { name }),
                ("type", "result"),
                ("title", Summary(note.Body)),
                ("status", note.Status),
                ("pbi", pbi),
                ("task", task),
                ("run", note.RunId is null ? null : $"RUN-{note.RunId}"),
                ("agent", note.Agent),
                ("created_by", $"agent:{note.Agent}"),
                ("created", NoteText.IsoDate(note.Created)),
                ("updated", NoteText.IsoDate(note.Created)),
                ("tags", pbi is null ? new[] { "powerloom", "result" } : new[] { "powerloom", $"pbi-{note.AdoId}", "result" }),
                ("related", new[] { pbi, task }.OfType<string>().ToArray()),
            ]),
            $"# {name} {Summary(note.Body)}",
            $"PBI: {pbi ?? NoteText.Empty}{(task is null ? "" : $" · Task: {task}")} · Agent: {note.Agent} · Status: {note.Status}",
            note.Body,
            "## Evidence",
            note.Evidence.Count == 0 ? "–" : NoteText.Bullets(note.Evidence.Select(EvidenceLine)),
            notesSection,
        ]);
    }

    // The body's first non-empty line, without a heading marker, capped: an agent that starts with a paragraph instead
    // of a heading would otherwise give the note a paragraph for a title.
    private static string Summary(string body)
    {
        var line = body.Split('\n').Select(item => item.Trim()).FirstOrDefault(item => item.Length > 0) ?? "-";
        var text = line.TrimStart('#').Trim();

        return text.Length <= TitleMax ? text : $"{text[..TitleMax].TrimEnd()}…";
    }

    private static string EvidenceLine(ResultEvidence item)
    {
        return item.Quote is null ? $"`{item.Ref}`: {item.Note}" : $"`{item.Ref}`: {item.Note} — \"{item.Quote}\"";
    }
}
