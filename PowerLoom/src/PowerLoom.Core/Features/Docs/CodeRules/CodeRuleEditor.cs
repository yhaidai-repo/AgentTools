using System.Text.RegularExpressions;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.CodeRules.Models;

namespace PowerLoom.Features.Docs.CodeRules;

// Changes to rules already in a note: an edit of one rule's text, taking a rule out of use, and promoting repo rules to one global rule.
// Each runs under the notes' locks, reads the note as it is now, changes only the records it names and keeps the note's line endings, and
// writes nothing when any rule it names is missing or already retired. A repo rule is never edited into a repeat of an active global rule.
// A promotion writes the global note first and then each repo note: when a write fails the answer says what was written, and running the same
// promotion again finishes it (a repo rule already retired as replaced by that global rule, or already trimmed for it, counts as done).
public sealed partial class CodeRuleEditor(CodeRuleNoteStore store)
{
    private const string GlobalPath = "code-rules/global.md";

    public async Task<Outcome<ChangedCodeRule>> UpdateAsync(string vault, UpdateCodeRuleRequest request, CancellationToken cancellation)
    {
        var problem = UpdateProblem(request);

        if (problem is not null)
            return Outcome<ChangedCodeRule>.Failure(Problem.Invalid(problem));

        return await EditAsync(vault, request.Repo, request.Id, "updated", record => UpdateRepeatAsync(vault, request, record, cancellation), (note, record) => CodeRuleEdits.Update(note, record, request, store.Today()), cancellation);
    }

    public async Task<Outcome<ChangedCodeRule>> RetireAsync(string vault, RetireCodeRuleRequest request, CancellationToken cancellation)
    {
        var problem = RetireProblem(request);

        if (problem is not null)
            return Outcome<ChangedCodeRule>.Failure(Problem.Invalid(problem));

        return await EditAsync(vault, request.Repo, request.Id, "retired", _ => Task.FromResult<Problem?>(null), (note, record) => CodeRuleEdits.Retire(note, record, request.Reason, request.ReplacedBy, store.Today()), cancellation);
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

    private async Task<Outcome<ChangedCodeRule>> EditAsync(string vault, string? repo, string id, string change, Func<CodeRuleRecord, Task<Problem?>> check, Func<string, CodeRuleRecord, string> edit, CancellationToken cancellation)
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

        var refused = await check(found.Value);

        if (refused is not null)
            return Outcome<ChangedCodeRule>.Failure(refused);

        await store.WriteChangedAsync(vault, path, note, edit(note!, found.Value), cancellation);

        return Outcome<ChangedCodeRule>.Success(new ChangedCodeRule(path, id, change));
    }

    // A repo rule whose instruction or applies-to changes must not become a repeat of an active global rule.
    private Task<Problem?> UpdateRepeatAsync(string vault, UpdateCodeRuleRequest request, CodeRuleRecord record, CancellationToken cancellation)
    {
        if (CodeRuleChecks.ScopeOf(request.Id) != CodeRuleRender.RepoScope || (request.Rule is null && request.AppliesTo is null))
            return Task.FromResult<Problem?>(null);

        return store.RepeatedGlobalRuleAsync(vault, request.Rule ?? record.Title, request.AppliesTo ?? record.AppliesTo, cancellation);
    }

    private async Task<Outcome<PromotedCodeRules>> PromoteHeldAsync(string vault, PromoteCodeRulesRequest request, IReadOnlyList<string> paths, CancellationToken cancellation)
    {
        var notes = new Dictionary<string, string?>();

        foreach (var path in paths)
            notes[path] = await store.ReadAsync(vault, path, cancellation);

        var existing = notes[GlobalPath] is null ? null : CodeRuleNotes.ActiveSame(CodeRuleParser.Parse(notes[GlobalPath]!), request.Rule, request.AppliesTo);
        var steps = StepsOf(request, notes, existing);

        if (!steps.Ok)
            return Outcome<PromotedCodeRules>.Failure(steps.Problem);

        var refused = await RepeatedRepoPartAsync(vault, steps.Value.Where(step => !step.Done), cancellation);

        if (refused is not null)
            return Outcome<PromotedCodeRules>.Failure(refused);

        var global = CodeRuleNotes.Append(notes[GlobalPath], CodeRuleRender.GlobalScope, "", [GlobalDraft(request, MergedSource(request, steps.Value))], store.Today());
        var writes = RepoNotesAfter(steps.Value.Where(step => !step.Done).ToList(), notes, global.Ids[0]).Prepend((GlobalPath, global.Text)).ToList();
        var failure = await WriteAllAsync(vault, writes, notes, cancellation);

        return failure is null ? Outcome<PromotedCodeRules>.Success(new PromotedCodeRules(GlobalPath, global.Ids[0], Labels(request, trimmed: false), Labels(request, trimmed: true))) : Outcome<PromotedCodeRules>.Failure(failure);
    }

    // Each repo rule as its note holds it; a rule that is missing or retired for another reason stops the promotion.
    private static Outcome<List<PromotionStep>> StepsOf(PromoteCodeRulesRequest request, Dictionary<string, string?> notes, CodeRuleRecord? existing)
    {
        var steps = new List<PromotionStep>();

        foreach (var promoted in request.Rules)
        {
            var record = FindRule(notes[PathOf(promoted)], PathOf(promoted), promoted.Id);

            if (!record.Ok)
                return Outcome<List<PromotionStep>>.Failure(record.Problem);

            var done = IsDone(record.Value, existing);

            if (!record.Value.Active && !done)
                return Outcome<List<PromotionStep>>.Failure(Problem.Conflict($"{promoted.Id} in {PathOf(promoted)} is already retired."));

            steps.Add(new PromotionStep(promoted, record.Value, done));
        }

        return Outcome<List<PromotionStep>>.Success(steps);
    }

    private static bool IsDone(CodeRuleRecord record, CodeRuleRecord? global)
    {
        return global is not null && (record.Active ? record.Text.Contains($"moved to {global.Id})", StringComparison.Ordinal) : record.Text.Contains($"replaced by {global.Id} (", StringComparison.Ordinal));
    }

    private async Task<Problem?> RepeatedRepoPartAsync(string vault, IEnumerable<PromotionStep> pending, CancellationToken cancellation)
    {
        foreach (var step in pending.Where(step => step.Rule.RepoPart is not null))
        {
            var repeated = await store.RepeatedGlobalRuleAsync(vault, step.Rule.RepoPart!, step.Record.AppliesTo, cancellation);

            if (repeated is not null)
                return repeated;
        }

        return null;
    }

    private IEnumerable<(string Path, string Text)> RepoNotesAfter(List<PromotionStep> pending, Dictionary<string, string?> notes, string globalId)
    {
        return pending.GroupBy(step => PathOf(step.Rule)).Select(group => (group.Key, RepoNoteAfter(notes[group.Key]!, group.Select(step => step.Rule), globalId)));
    }

    // The global note goes first, so a failure part-way leaves a global rule that the repo copies can still be retired for.
    private async Task<Problem?> WriteAllAsync(string vault, List<(string Path, string Text)> writes, Dictionary<string, string?> notes, CancellationToken cancellation)
    {
        var written = new List<string>();

        try
        {
            foreach (var (path, text) in writes)
            {
                await store.WriteChangedAsync(vault, path, notes[path], text, cancellation);
                written.Add(path);
            }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            var missing = writes.Select(write => write.Path).Except(written);

            return new Problem(500, $"The promotion stopped part-way ({error.Message}). Written: {(written.Count == 0 ? "nothing" : string.Join(", ", written))}. Not written: {string.Join(", ", missing)}. Run the same promotion again to finish it.");
        }

        return null;
    }

    // The sources of every repo rule, each listed once, with the one the request adds.
    private static string MergedSource(PromoteCodeRulesRequest request, IEnumerable<PromotionStep> steps)
    {
        var sources = steps.SelectMany(step => SourcesOf(step.Record, step.Rule)).ToList();

        sources.AddRange(string.IsNullOrWhiteSpace(request.Source) ? [] : [CodeRuleRender.OneLine(request.Source)]);

        return string.Join("; ", sources.Distinct(StringComparer.OrdinalIgnoreCase));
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

    private static Outcome<CodeRuleRecord> FindRule(string? note, string path, string id)
    {
        var record = note is null ? null : CodeRuleParser.Parse(note).FirstOrDefault(rule => rule.Id == id);

        return record is null ? Outcome<CodeRuleRecord>.Failure(Problem.NotFound($"{path} has no rule {id}.")) : Outcome<CodeRuleRecord>.Success(record);
    }

    private static Outcome<CodeRuleRecord> ActiveRule(string? note, string path, string id)
    {
        var found = FindRule(note, path, id);

        if (!found.Ok)
            return found;

        return found.Value.Active ? found : Outcome<CodeRuleRecord>.Failure(Problem.Conflict($"{id} in {path} is already retired."));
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
