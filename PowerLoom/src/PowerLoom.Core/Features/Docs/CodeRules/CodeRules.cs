using PowerLoom.Contracts;
using PowerLoom.Features.Docs.CodeRules.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Docs.CodeRules;

// The one writer of a vault's code rules notes (PowerLoom's single write API): Better Review's run sends the rules it learned, the note is
// read, changed and written back under the note's lock file (the one every writer of a note takes), so appends at the same time get distinct
// ids and a person's edit is never overwritten with an older copy. A vault that isn't mounted is refused, nothing written: the caller keeps
// the rules in the review's details.
public sealed class CodeRules(VaultFiles files, TimeProvider clock, PowerLoomDbContext db)
{
    private const int MaxRules = 50;
    private const int CategoryMax = 80;

    private static readonly string[] Kinds = ["decision", "lesson"];

    public async Task<Outcome<AppendedCodeRules>> AppendAsync(string vault, AppendCodeRulesRequest request, CancellationToken cancellation)
    {
        var problem = RequestProblem(request);

        if (problem is not null)
            return Outcome<AppendedCodeRules>.Failure(Problem.Invalid(problem));

        if (!await db.VaultExistsAsync(vault, cancellation))
            return Outcome<AppendedCodeRules>.Failure(Problem.NotFound($"{vault} isn't an active vault."));

        if (!files.FolderExists(vault))
            return Outcome<AppendedCodeRules>.Failure(Problem.Conflict(VaultFiles.NotMountedMessage(vault)));

        var path = CodeRulePaths.Of(request.Scope, request.Repo);

        files.EnsureFolderOf(vault, path);

        using var held = await files.LockAsync(vault, path, cancellation);

        if (held is null)
            return Outcome<AppendedCodeRules>.Failure(Problem.Conflict($"{path} is being written by another process: try again in a moment."));

        return Outcome<AppendedCodeRules>.Success(await AppendHeldAsync(vault, path, request, cancellation));
    }

    private async Task<AppendedCodeRules> AppendHeldAsync(string vault, string path, AppendCodeRulesRequest request, CancellationToken cancellation)
    {
        var text = await files.ReadTextAsync(vault, path, cancellation);
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).ToString("yyyy-MM-dd");
        var appended = CodeRuleNotes.Append(text, request.Scope, request.Repo ?? "", request.Rules, today);

        if (text is null || appended.Text.TrimEnd() != text.TrimEnd())
            await files.WriteTextAsync(vault, path, appended.Text, cancellation);

        return new AppendedCodeRules(path, appended.Ids);
    }

    private static string? RequestProblem(AppendCodeRulesRequest request)
    {
        if (request.Scope is not (CodeRuleRender.RepoScope or CodeRuleRender.GlobalScope))
            return "scope is repo or global.";

        if (request.Scope == CodeRuleRender.RepoScope && string.IsNullOrWhiteSpace(request.Repo))
            return "a repo rule names its repo.";

        if (request.Rules.Count is 0 or > MaxRules)
            return $"send 1 to {MaxRules} rules.";

        return request.Rules.Select(DraftProblem).FirstOrDefault(found => found is not null);
    }

    private static string? DraftProblem(CodeRuleDraftRequest draft)
    {
        if (!Kinds.Contains(draft.Kind))
            return "a rule's kind is decision or lesson.";

        if (new[] { draft.Rule, draft.AppliesTo, draft.Reason, draft.Category, draft.Source }.Any(string.IsNullOrWhiteSpace))
            return "a rule needs its instruction, where it applies, why, its category and its source.";

        return draft.Category.Trim().Length > CategoryMax || draft.Category.Contains('\n') ? $"a category is one line of at most {CategoryMax} characters." : null;
    }
}
