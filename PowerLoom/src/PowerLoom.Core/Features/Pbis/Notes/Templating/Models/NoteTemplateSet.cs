namespace PowerLoom.Features.Pbis.Notes.Templating.Models;

// The templates of one backlog vault: the shipped default of each name, or the vault's own `_templates/<name>.md`.
public sealed record NoteTemplateSet(string Pbi, string Bug, string Task, string HumanTask, string Question, string Finding, string Result)
{
    public static NoteTemplateSet Defaults { get; } = new(
        DefaultNoteTemplates.Of(NoteTemplateNames.Pbi),
        DefaultNoteTemplates.Of(NoteTemplateNames.Bug),
        DefaultNoteTemplates.Of(NoteTemplateNames.Task),
        DefaultNoteTemplates.Of(NoteTemplateNames.HumanTask),
        DefaultNoteTemplates.Of(NoteTemplateNames.Question),
        DefaultNoteTemplates.Of(NoteTemplateNames.Finding),
        DefaultNoteTemplates.Of(NoteTemplateNames.Result));
}
