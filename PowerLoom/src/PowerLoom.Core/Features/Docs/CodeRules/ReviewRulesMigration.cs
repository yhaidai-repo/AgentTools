using PowerLoom.Features.Docs.CodeRules.Models;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Docs.CodeRules;

// Each vault's earlier review rules notes (`review-rules/<repo>.md`) become code rules notes (`code-rules/<repo>.md`) once, at PowerLoom's start
// (user decision 2026-11-14): the records go under `## General` with their ids. A note whose code rules target exists is left alone and
// nothing is written (it is reported, for a person to merge), so a run after the move, or a second process starting at the same time, changes
// nothing: the note is created only when there is none. An emptied `review-rules` folder is removed.
public sealed class ReviewRulesMigration(VaultFiles files)
{
    public async Task<MigratedReviewRules> MigrateAsync(string vault, CancellationToken cancellation)
    {
        var moved = new List<string>();
        var left = new List<string>();

        foreach (var name in files.FilesIn(vault, CodeRulePaths.ReviewRulesFolder).Where(file => file.EndsWith(".md", StringComparison.OrdinalIgnoreCase)))
            (await MoveAsync(vault, name, cancellation) ? moved : left).Add(name);

        files.DeleteFolderIfEmpty(vault, CodeRulePaths.ReviewRulesFolder);

        return new MigratedReviewRules(moved, left);
    }

    private async Task<bool> MoveAsync(string vault, string name, CancellationToken cancellation)
    {
        var source = $"{CodeRulePaths.ReviewRulesFolder}/{name}";
        var target = CodeRulePaths.Of(CodeRuleRender.RepoScope, Path.GetFileNameWithoutExtension(name));
        var text = await files.ReadTextAsync(vault, source, cancellation);

        if (text is null || !await files.TryCreateTextAsync(vault, target, ReviewRulesNote.Migrate(text), cancellation))
            return false;

        files.Delete(vault, source);

        return true;
    }
}
