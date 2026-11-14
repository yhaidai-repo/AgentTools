using PowerLoom.Features.Pbis.Notes.Templating.Models;
using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Features.Pbis.Notes.Templating;

// Loads a vault's templates. PowerLoom writes nothing to `_templates/`: a file there is the user's own, and wins over the default
// (except the text older versions seeded, which is the old default). Read on every render, so an edit applies to the next one.
public sealed class NoteTemplates(BacklogFiles files)
{
    public async Task<NoteTemplateSet> LoadAsync(string vault, CancellationToken cancellation)
    {
        var pbi = await OwnAsync(vault, NoteTemplateNames.Pbi, cancellation);
        var bug = await OwnAsync(vault, NoteTemplateNames.Bug, cancellation);

        return new NoteTemplateSet(
            pbi ?? DefaultNoteTemplates.Of(NoteTemplateNames.Pbi),
            bug ?? pbi ?? DefaultNoteTemplates.Of(NoteTemplateNames.Bug),
            await OwnAsync(vault, NoteTemplateNames.Task, cancellation) ?? DefaultNoteTemplates.Of(NoteTemplateNames.Task),
            await OwnAsync(vault, NoteTemplateNames.HumanTask, cancellation) ?? DefaultNoteTemplates.Of(NoteTemplateNames.HumanTask),
            await OwnAsync(vault, NoteTemplateNames.Question, cancellation) ?? DefaultNoteTemplates.Of(NoteTemplateNames.Question),
            await OwnAsync(vault, NoteTemplateNames.Finding, cancellation) ?? DefaultNoteTemplates.Of(NoteTemplateNames.Finding),
            await OwnAsync(vault, NoteTemplateNames.Result, cancellation) ?? DefaultNoteTemplates.Of(NoteTemplateNames.Result));
    }

    // The vault's own file, or null when there is none worth using. A bug has no `bug.md` of its own in a vault that edited `pbi.md`:
    // it follows that one, as bugs always did, before the shipped bug template.
    private async Task<string?> OwnAsync(string vault, string name, CancellationToken cancellation)
    {
        var own = await files.ReadTextAsync(vault, NoteTemplateNames.PathOf(name), cancellation);

        return own is null || IsBlankOrSeeded(name, own) ? null : own;
    }

    private static bool IsBlankOrSeeded(string name, string text)
    {
        var seeded = DefaultNoteTemplates.Seeded(name);

        return string.IsNullOrWhiteSpace(text) || (seeded is not null && Normalize(text) == Normalize(seeded));
    }

    private static string Normalize(string text) => text.ReplaceLineEndings("\n").Trim();
}
