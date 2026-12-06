using PowerLoom.Features.Docs.CodeRules;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// Where a draft goes among a repo's notes, each in turn (the drafts before it included): a named id is that case; a draft whose identity
// marker is in a case is that case, so a retried save adds nothing; a draft that is the same active case of its feature (title and criterion,
// case, punctuation and spacing set aside) takes that id; any other is appended to its feature's note with the next id of the repo. A text
// change of an existing case is refused when the case is retired, or when the version the run read is not the case's version now (a person
// changed it since): the person's text stays. Results replace a case's `Last result` line whatever its version, retired ones included.
public static class TestCaseNotes
{
    private const string HandOrigin = "hand";

    // `mergeActivates` false: a draft merged into a Draft case leaves it Draft (a person's add approves no Draft it matches, KI-046).
    public static PlacedTestCase Place(TestCaseNoteSet set, TestCaseDraftRequest draft, IReadOnlySet<string> existingNotes, string today, bool mergeActivates = true)
    {
        if (!string.IsNullOrWhiteSpace(draft.Id))
        {
            var named = set.Find(draft.Id);

            return named is null ? Refused($"{set.Key} has no case {draft.Id}.") : Changed(set, named, draft, today);
        }

        var published = string.IsNullOrEmpty(draft.Identity) ? null : set.FindByIdentity(draft.Identity);

        if (published is not null)
        {
            return Changed(set, published, draft, today);
        }

        var path = TestCasePaths.NoteOf(set.Key, draft.Feature);
        var same = ActiveSame(set, path, TestCaseRender.TextOf(draft));

        return same is null ? Added(set, path, draft, existingNotes, today) : Merged(set, same, draft with { Ran = draft.Ran && mergeActivates });
    }

    // The case's result line; the problem to report when the save has no such case.
    public static string? WithResult(TestCaseNoteSet set, TestCaseResultRequest result)
    {
        var found = string.IsNullOrWhiteSpace(result.Id) ? set.FindByIdentity(result.Identity!) : set.Find(result.Id);

        if (found is null)
        {
            return $"{set.Key} has no case {(string.IsNullOrWhiteSpace(result.Id) ? $"with identity {result.Identity}" : result.Id)}.";
        }

        set.ReplaceRecord(found, TestCaseEdits.WithLastResult(found.Record.Text, TestCaseRender.LastResult(result), set.EolOf(found.Path)));

        return null;
    }

    public static PlacedTestCase Refused(string reason) => new(null, null, "refused", reason);

    private static LocatedTestCase? ActiveSame(TestCaseNoteSet set, string path, TestCaseText content)
    {
        var key = CodeRuleNotes.KeyOf(content.Title, content.Criterion);

        return set.CasesIn(path).FirstOrDefault(found => found.Record.Status != TestCaseStatus.Retired && CodeRuleNotes.KeyOf(found.Record.Content.Title, found.Record.Content.Criterion) == key);
    }

    private static PlacedTestCase Changed(TestCaseNoteSet set, LocatedTestCase found, TestCaseDraftRequest draft, string today)
    {
        var content = TestCaseRender.TextOf(draft);
        var textChanged = !TestCaseRender.SameText(found.Record.Content, content);
        var refusal = FeatureRefusal(found, draft) ?? (textChanged ? ChangeRefusal(found.Record, draft) : null);

        if (refusal is not null)
        {
            return Refused(refusal);
        }

        var eol = set.EolOf(found.Path);
        var text = textChanged ? TestCaseEdits.WithUpdated(TestCaseEdits.WithContent(found.Record.Text, content, eol), today, draft.ChangeReason!, eol) : found.Record.Text;

        set.ReplaceRecord(found, Activated(text, found.Record, draft, eol));

        return new PlacedTestCase(found.Record.Id, found.Path, textChanged ? "updated" : "unchanged", null);
    }

    private static PlacedTestCase Merged(TestCaseNoteSet set, LocatedTestCase same, TestCaseDraftRequest draft)
    {
        var staysDraft = same.Record.Status == TestCaseStatus.Draft && !draft.Ran;

        set.ReplaceRecord(same, Activated(same.Record.Text, same.Record, draft, set.EolOf(same.Path)));

        return new PlacedTestCase(same.Record.Id, same.Path, staysDraft ? "merged-draft" : "merged", null);
    }

    private static PlacedTestCase Added(TestCaseNoteSet set, string path, TestCaseDraftRequest draft, IReadOnlySet<string> existingNotes, string today)
    {
        var note = set.TextOf(path);
        var problem = note is null ? NewFeatureProblem(draft, existingNotes) : null;

        if (problem is not null)
        {
            return Refused(problem);
        }

        var text = note ?? TestCaseRender.Header(set.Key, draft.Feature, draft.FeatureNotes ?? [], today);
        var eol = TestCaseEdits.EolOf(text);
        var id = set.NextId();
        var record = TestCaseRender.Record(id, TestCaseRender.TextOf(draft), draft.Ran ? TestCaseStatus.Active : TestCaseStatus.Draft, draft.Origin, today, draft.Identity).Replace("\n", eol);

        set.Set(path, $"{text.TrimEnd()}{eol}{eol}{record}{eol}");

        return new PlacedTestCase(id, path, "added", null);
    }

    // A case that ran in an approved run is no longer a Draft.
    private static string Activated(string text, TestCaseRecord record, TestCaseDraftRequest draft, string eol)
    {
        return draft.Ran && record.Status == TestCaseStatus.Draft ? TestCaseEdits.WithStatusWord(text, TestCaseStatus.Active, eol) : text;
    }

    private static string? FeatureRefusal(LocatedTestCase found, TestCaseDraftRequest draft)
    {
        var feature = TestCasePaths.FeatureOf(found.Path);

        return feature == draft.Feature ? null : $"{found.Record.Id} is in feature {feature}, not {draft.Feature}.";
    }

    private static string? ChangeRefusal(TestCaseRecord record, TestCaseDraftRequest draft)
    {
        if (record.Status == TestCaseStatus.Retired)
        {
            return $"{record.Id} is retired: it takes results but no text change.";
        }

        if (draft.BasedOn != TestCaseVersion.Of(record.Text))
        {
            return $"{record.Id} changed since the run read it: the note keeps the person's text.";
        }

        return string.IsNullOrWhiteSpace(draft.ChangeReason) ? $"a change of {record.Id} needs its reason (changeReason)." : null;
    }

    // A person starts a feature only by naming its feature notes; a run (agent, ado) may start it without them. Notes that are named must be in the vault.
    private static string? NewFeatureProblem(TestCaseDraftRequest draft, IReadOnlySet<string> existingNotes)
    {
        var named = draft.FeatureNotes ?? [];

        if (named.Count == 0)
        {
            return draft.Origin == HandOrigin ? $"feature {draft.Feature} is new: name its feature notes (featureNotes)." : null;
        }

        var missing = named.Where(note => !existingNotes.Contains(note)).ToList();

        return missing.Count == 0 ? null : $"the feature notes of new feature {draft.Feature} are not in the vault: {string.Join(", ", missing)}.";
    }
}
