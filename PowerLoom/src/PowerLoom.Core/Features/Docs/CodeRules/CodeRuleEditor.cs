using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// Changes to rules already in a note: an edit of one rule's text, taking a rule out of use, and promoting repo rules to one global rule.
// Each runs under the notes' locks, reads the note as it is now, changes only the records it names and keeps the note's line endings, and
// writes nothing when any rule it names is missing or already retired.
public sealed partial class CodeRuleEditor(CodeRuleNoteStore store)
{
    private const string GlobalPath = "code-rules/global.md";

    public async Task<Outcome<ChangedCodeRule>> UpdateAsync(string vault, UpdateCodeRuleRequest request, CancellationToken cancellation)
    {
        var problem = UpdateProblem(request);

        if (problem is not null)
            return Outcome<ChangedCodeRule>.Failure(Problem.Invalid(problem));

        return await EditAsync(vault, request.Repo, request.Id, "updated", (note, record) => CodeRuleEdits.Update(note, record, request, store.Today()), cancellation);
    }

    public async Task<Outcome<ChangedCodeRule>> RetireAsync(string vault, RetireCodeRuleRequest request, CancellationToken cancellation)
    {
        var problem = RetireProblem(request);

        if (problem is not null)
            return Outcome<ChangedCodeRule>.Failure(Problem.Invalid(problem));

        return await EditAsync(vault, request.Repo, request.Id, "retired", (note, record) => CodeRuleEdits.Retire(note, record, request.Reason, request.ReplacedBy, store.Today()), cancellation);
    }

    public async Task<Outcome<PromotedCodeRules>> PromoteAsync(string vault, PromoteCodeRulesRequest request, CancellationToken cancellation)
    {
        var problem = PromoteProblem(request);

        if (problem is not null)
            return Outcome<PromotedCodeRules>.Failure(Problem.Invalid(problem));

        var notReady = await store.NotReadyAsync(vault, cancellation);

        if (notReady is not null)
            return Outcome<PromotedCodeRules>.Failure(notReady);

        var paths = new[] { GlobalPath }.Concat(request.Rules.Select(PathOf).Distinct().Order(StringComparer.Ordinal)).ToList();
        var locked = await store.LockAsync(vault, paths, cancellation);

        if (!locked.Ok)
            return Outcome<PromotedCodeRules>.Failure(locked.Problem);

        using var held = locked.Value;

        return await PromoteHeldAsync(vault, request, paths, cancellation);
    }

    private async Task<Outcome<ChangedCodeRule>> EditAsync(string vault, string? repo, string id, string change, Func<string, CodeRuleRecord, string> edit, CancellationToken cancellation)
    {
        var path = CodeRulePaths.Of(CodeRuleChecks.ScopeOf(id), repo);
        var notReady = await store.NotReadyAsync(vault, cancellation);

        if (notReady is not null)
            return Outcome<ChangedCodeRule>.Failure(notReady);

        var locked = await store.LockAsync(vault, [path], cancellation);

        if (!locked.Ok)
            return Outcome<ChangedCodeRule>.Failure(locked.Problem);

        using var held = locked.Value;
        var note = await store.ReadAsync(vault, path, cancellation);
        var found = ActiveRule(note, path, id);

        if (!found.Ok)
            return Outcome<ChangedCodeRule>.Failure(found.Problem);

        await store.WriteChangedAsync(vault, path, note, edit(note!, found.Value), cancellation);

        return Outcome<ChangedCodeRule>.Success(new ChangedCodeRule(path, id, change));
    }

    private async Task<Outcome<PromotedCodeRules>> PromoteHeldAsync(string vault, PromoteCodeRulesRequest request, IReadOnlyList<string> paths, CancellationToken cancellation)
    {
        var notes = new Dictionary<string, string?>();

        foreach (var path in paths)
            notes[path] = await store.ReadAsync(vault, path, cancellation);

        var sources = MergedSource(request, notes);

        if (!sources.Ok)
            return Outcome<PromotedCodeRules>.Failure(sources.Problem);

        var global = CodeRuleNotes.Append(notes[GlobalPath], CodeRuleRender.GlobalScope, "", [GlobalDraft(request, sources.Value)], store.Today());
        var id = global.Ids[0];
        var changed = request.Rules.GroupBy(PathOf).ToDictionary(group => group.Key, group => RepoNoteAfter(notes[group.Key]!, group, id));

        await store.WriteChangedAsync(vault, GlobalPath, notes[GlobalPath], global.Text, cancellation);

        foreach (var (path, text) in changed)
            await store.WriteChangedAsync(vault, path, notes[path], text, cancellation);

        return Outcome<PromotedCodeRules>.Success(new PromotedCodeRules(GlobalPath, id, Labels(request, trimmed: false), Labels(request, trimmed: true)));
    }

    // The sources of every repo rule, each listed once, with the one the request adds; a rule that is missing or retired stops the promotion.
    private Outcome<string> MergedSource(PromoteCodeRulesRequest request, Dictionary<string, string?> notes)
    {
        var sources = new List<string>();

        foreach (var promoted in request.Rules)
        {
            var found = ActiveRule(notes[PathOf(promoted)], PathOf(promoted), promoted.Id);

            if (!found.Ok)
                return Outcome<string>.Failure(found.Problem);

            sources.AddRange(SourcesOf(found.Value, promoted));
        }

        sources.AddRange(string.IsNullOrWhiteSpace(request.Source) ? [] : [CodeRuleRender.OneLine(request.Source)]);

        return Outcome<string>.Success(string.Join("; ", sources.Distinct(StringComparer.OrdinalIgnoreCase)));
    }

    private static IEnumerable<string> SourcesOf(CodeRuleRecord rule, PromotedRepoRule promoted)
    {
        var line = SourceLine().Match(rule.Text);
        var listed = line.Success ? line.Groups[1].Value.Split(';').Select(source => source.Trim()).Where(source => source.Length > 0).ToList() : [];

        return listed.Count > 0 ? listed : [$"promoted from {promoted.Repo} {promoted.Id}"];
    }

    private string RepoNoteAfter(string note, IEnumerable<PromotedRepoRule> rules, string globalId)
    {
        foreach (var promoted in rules)
            note = RepoRuleAfter(note, promoted, globalId);

        return note;
    }

    // Parsed again for each rule, as the records move once one before it is changed.
    private string RepoRuleAfter(string note, PromotedRepoRule promoted, string globalId)
    {
        var record = CodeRuleParser.Parse(note).First(rule => rule.Id == promoted.Id);

        if (promoted.RepoPart is null)
            return CodeRuleEdits.Retire(note, record, $"promoted to global as {globalId}", globalId, store.Today());

        var trimmed = new UpdateCodeRuleRequest(promoted.Repo, promoted.Id, promoted.RepoPart, null, null, null, $"the part for every repo moved to {globalId}");

        return CodeRuleEdits.Update(note, record, trimmed, store.Today());
    }

    private static CodeRuleDraftRequest GlobalDraft(PromoteCodeRulesRequest request, string source)
    {
        return new CodeRuleDraftRequest("decision", request.Rule, request.AppliesTo, request.Why, request.Category, null, request.Example, source, "", null);
    }

    private static string[] Labels(PromoteCodeRulesRequest request, bool trimmed)
    {
        return request.Rules.Where(promoted => (promoted.RepoPart is not null) == trimmed).Select(promoted => $"{promoted.Repo} {promoted.Id}").ToArray();
    }

    private static Outcome<CodeRuleRecord> ActiveRule(string? note, string path, string id)
    {
        var record = note is null ? null : CodeRuleParser.Parse(note).FirstOrDefault(rule => rule.Id == id);

        if (record is null)
            return Outcome<CodeRuleRecord>.Failure(Problem.NotFound($"{path} has no rule {id}."));

        return record.Active ? Outcome<CodeRuleRecord>.Success(record) : Outcome<CodeRuleRecord>.Failure(Problem.Conflict($"{id} in {path} is already retired."));
    }

    private static string PathOf(PromotedRepoRule promoted) => CodeRulePaths.Of(CodeRuleRender.RepoScope, promoted.Repo);

    private static string? UpdateProblem(UpdateCodeRuleRequest request)
    {
        var changes = new[] { request.Rule, request.AppliesTo, request.Why };

        if (CodeRuleChecks.RuleIdProblem(request.Id, request.Repo) is { } idProblem)
            return idProblem;

        if (changes.All(change => change is null) && request.Example is null)
            return "send what to change: the rule, where it applies, why or the example.";

        if (changes.Any(change => change is not null && string.IsNullOrWhiteSpace(change)) || string.IsNullOrWhiteSpace(request.ChangeReason))
            return "a changed field and the reason for the change are not blank.";

        return CodeRuleChecks.ExampleProblem(request.Example);
    }

    private static string? RetireProblem(RetireCodeRuleRequest request)
    {
        if (CodeRuleChecks.RuleIdProblem(request.Id, request.Repo) is { } idProblem)
            return idProblem;

        if (string.IsNullOrWhiteSpace(request.Reason))
            return "a retired rule needs its reason.";

        return request.ReplacedBy is not null && (!CodeRuleChecks.IsRuleId(request.ReplacedBy) || request.ReplacedBy == request.Id) ? $"{request.ReplacedBy} isn't the id of another rule." : null;
    }

    private static string? PromoteProblem(PromoteCodeRulesRequest request)
    {
        if (request.Rules.Count is 0 or > CodeRuleChecks.MaxRules)
            return $"name 1 to {CodeRuleChecks.MaxRules} repo rules.";

        if (request.Rules.Any(promoted => CodeRuleChecks.RuleIdProblem(promoted.Id, promoted.Repo) is not null || promoted.Id.StartsWith("GR-")))
            return "promote repo rules: each is an RV-nnn id with its repo.";

        if (request.Rules.Select(promoted => (PathOf(promoted), promoted.Id)).Distinct().Count() != request.Rules.Count)
            return "each repo rule is named once.";

        if (request.Rules.Any(promoted => promoted.RepoPart is not null && string.IsNullOrWhiteSpace(promoted.RepoPart)))
            return "a trimmed repo rule needs its repo-specific instruction.";

        return CodeRuleChecks.DraftProblem(GlobalDraft(request, "-"));
    }

    [GeneratedRegex(@"^- Source:[ \t]*(.*)$", RegexOptions.Multiline)]
    private static partial Regex SourceLine();
}
