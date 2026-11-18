using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Docs.CodeRules;

// Each vault's code rules notes that lack a header line ("one rule, one place", the pointer to the report template) get it, at PowerLoom's start (CodeRuleHeader: once per note,
// a run again changes nothing). The note is changed under its lock; one that another process holds is skipped and gets the line at the next start.
public sealed class CodeRuleHeaderMigration(VaultFiles files)
{
    private const string GlobalName = "global.md";

    public async Task<IReadOnlyList<string>> MigrateAsync(string vault, CancellationToken cancellation)
    {
        var changed = new List<string>();

        foreach (var name in files.FilesIn(vault, CodeRulePaths.Folder).Where(IsRulesNote))
        {
            if (await MigrateNoteAsync(vault, name, cancellation))
                changed.Add(name);
        }

        return changed;
    }

    // The report template next to the notes is PowerLoom's own file, not a rules note.
    private static bool IsRulesNote(string file) => file.EndsWith(".md", StringComparison.OrdinalIgnoreCase) && !file.StartsWith('_');

    private async Task<bool> MigrateNoteAsync(string vault, string name, CancellationToken cancellation)
    {
        var path = $"{CodeRulePaths.Folder}/{name}";

        using var held = await files.LockAsync(vault, path, cancellation);

        if (held is null)
            return false;

        var note = await files.ReadTextAsync(vault, path, cancellation);
        var scope = name.Equals(GlobalName, StringComparison.OrdinalIgnoreCase) ? CodeRuleRender.GlobalScope : CodeRuleRender.RepoScope;
        var updated = note is null ? null : CodeRuleHeader.WithLines(note, scope);

        if (note is null || updated == note)
            return false;

        await files.WriteTextAsync(vault, path, updated!, cancellation);

        return true;
    }
}
