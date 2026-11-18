using PowerLoom.Contracts;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// The writer of a vault's code rules notes that adds rules (PowerLoom's single write API; CodeRuleEditor changes the ones already there):
// Better Review's run sends the rules it learned and a chat adds one, the note is read, changed and written back under the note's lock
// file (the one every writer of a note takes), so adds at the same time get distinct ids and a person's edit is never overwritten with an
// older copy. A vault that isn't mounted is refused, nothing written: the caller keeps the rules in the review's details. A global rule is
// never repeated in a repo's note: a rule added there that an active global rule already says is refused, naming it.
public sealed class CodeRules(CodeRuleNoteStore store)
{
    public async Task<Outcome<AppendedCodeRules>> AppendAsync(string vault, AppendCodeRulesRequest request, CancellationToken cancellation)
    {
        var problem = RequestProblem(request);

        if (problem is not null)
            return Outcome<AppendedCodeRules>.Failure(Problem.Invalid(problem));

        var appended = await ChangeNoteAsync(vault, request.Scope, request.Repo, request.Rules, cancellation);

        return appended.Ok ? Outcome<AppendedCodeRules>.Success(new AppendedCodeRules(appended.Value.Path, appended.Value.Ids)) : Outcome<AppendedCodeRules>.Failure(appended.Problem);
    }

    public async Task<Outcome<ChangedCodeRule>> AddAsync(string vault, AddCodeRuleRequest request, CancellationToken cancellation)
    {
        var draft = DraftOf(request);
        var problem = ScopeProblem(request.Scope, request.Repo) ?? CodeRuleChecks.DraftProblem(draft);

        if (problem is not null)
            return Outcome<ChangedCodeRule>.Failure(Problem.Invalid(problem));

        var repeated = await RepeatedGlobalRuleAsync(vault, request, draft, cancellation);

        if (repeated is not null)
            return Outcome<ChangedCodeRule>.Failure(repeated);

        var appended = await ChangeNoteAsync(vault, request.Scope, request.Repo, [draft], cancellation);

        return appended.Ok ? Outcome<ChangedCodeRule>.Success(new ChangedCodeRule(appended.Value.Path, appended.Value.Ids[0], appended.Value.Merged ? "merged" : "added")) : Outcome<ChangedCodeRule>.Failure(appended.Problem);
    }

    private async Task<Outcome<NoteChange>> ChangeNoteAsync(string vault, string scope, string? repo, IReadOnlyList<CodeRuleDraftRequest> drafts, CancellationToken cancellation)
    {
        var notReady = await store.NotReadyAsync(vault, cancellation);

        if (notReady is not null)
            return Outcome<NoteChange>.Failure(notReady);

        var path = CodeRulePaths.Of(scope, repo);
        var locked = await store.LockAsync(vault, [path], cancellation);

        if (!locked.Ok)
            return Outcome<NoteChange>.Failure(locked.Problem);

        using var held = locked.Value;

        return Outcome<NoteChange>.Success(await AppendHeldAsync(vault, path, scope, repo, drafts, cancellation));
    }

    private async Task<NoteChange> AppendHeldAsync(string vault, string path, string scope, string? repo, IReadOnlyList<CodeRuleDraftRequest> drafts, CancellationToken cancellation)
    {
        var text = await store.ReadAsync(vault, path, cancellation);
        var known = text is null ? [] : CodeRuleParser.Parse(text).Select(rule => rule.Id).ToHashSet();
        var appended = CodeRuleNotes.Append(text, scope, repo ?? "", drafts, store.Today());

        await store.WriteChangedAsync(vault, path, text, appended.Text, cancellation);

        return new NoteChange(path, appended.Ids, appended.Ids.All(known.Contains));
    }

    private async Task<Problem?> RepeatedGlobalRuleAsync(string vault, AddCodeRuleRequest request, CodeRuleDraftRequest draft, CancellationToken cancellation)
    {
        if (request.Scope != CodeRuleRender.RepoScope)
            return null;

        var global = await store.ReadAsync(vault, CodeRulePaths.Of(CodeRuleRender.GlobalScope, null), cancellation);
        var same = global is null ? null : CodeRuleNotes.ActiveSame(CodeRuleParser.Parse(global), draft.Rule, draft.AppliesTo);

        return same is null ? null : Problem.Conflict($"{same.Id} already says this for every repo (\"{same.Title}\", applies to {same.AppliesTo}): a global rule is never repeated in a repo's note. Update {same.Id} if it needs a change, or word this rule so it holds for this repo only.");
    }

    private static CodeRuleDraftRequest DraftOf(AddCodeRuleRequest request)
    {
        return new CodeRuleDraftRequest("decision", request.Rule ?? "", request.AppliesTo ?? "", request.Why ?? "", request.Category ?? "", null, request.Example, request.Source ?? "", "", null);
    }

    private static string? ScopeProblem(string scope, string? repo)
    {
        if (scope is not (CodeRuleRender.RepoScope or CodeRuleRender.GlobalScope))
            return "scope is repo or global.";

        return scope == CodeRuleRender.RepoScope && string.IsNullOrWhiteSpace(repo) ? "a repo rule names its repo." : null;
    }

    private static string? RequestProblem(AppendCodeRulesRequest request)
    {
        if (ScopeProblem(request.Scope, request.Repo) is { } scopeProblem)
            return scopeProblem;

        if (request.Rules.Count is 0 or > CodeRuleChecks.MaxRules)
            return $"send 1 to {CodeRuleChecks.MaxRules} rules.";

        return request.Rules.Select(CodeRuleChecks.DraftProblem).FirstOrDefault(found => found is not null);
    }
}
