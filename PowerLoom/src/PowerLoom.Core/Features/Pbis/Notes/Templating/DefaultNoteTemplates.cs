using System.Reflection;

namespace PowerLoom.Features.Pbis.Notes.Templating;

// The templates shipped with PowerLoom, embedded from Templates/*.md. `Seeded` is the text older versions wrote to a vault's
// `_templates/` for the user to edit; a vault file that still equals it is the old default, not an edit, so the new default applies.
public static class DefaultNoteTemplates
{
    private const string Prefix = "PowerLoom.NoteTemplates.";
    private const string SeededPrefix = "PowerLoom.NoteTemplates.Seeded.";

    public static string Of(string name) => Read($"{Prefix}{name}.md") ?? throw new InvalidOperationException($"no default note template '{name}'");

    public static string? Seeded(string name) => Read($"{SeededPrefix}{name}.md");

    private static string? Read(string resource)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource);

        if (stream is null)
            return null;

        using var reader = new StreamReader(stream);

        return reader.ReadToEnd().ReplaceLineEndings("\n");
    }
}
