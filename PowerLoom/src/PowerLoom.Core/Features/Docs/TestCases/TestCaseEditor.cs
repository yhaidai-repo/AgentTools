using PowerLoom.Contracts;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// Changes to cases already in a repo's notes, by a person, a chat or an agent: an edit of one case's text (or its approval, Draft to Active), and
// taking a case out of use. Each runs under the repo's id lock, reads the notes as they are now, changes only the record it names and keeps the
// note's line endings; a case that is missing or already retired writes nothing.
public sealed class TestCaseEditor(TestCaseNoteStore store)
{
    private const string AgentOrigin = "agent";

    public async Task<Outcome<ChangedTestCase>> UpdateAsync(string vault, UpdateTestCaseRequest request, CancellationToken cancellation)
    {
        var problem = UpdateProblem(request);

        if (problem is not null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Invalid(problem));
        }

        var today = store.Today();

        return await store.ChangeAsync(vault, request.Repo, set => Update(set, request, today), cancellation);
    }

    public async Task<Outcome<ChangedTestCase>> RetireAsync(string vault, RetireTestCaseRequest request, CancellationToken cancellation)
    {
        var problem = RetireProblem(request);

        if (problem is not null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Invalid(problem));
        }

        var today = store.Today();

        return await store.ChangeAsync(vault, request.Repo, set => Retire(set, request, today), cancellation);
    }

    private static Outcome<ChangedTestCase> Update(TestCaseNoteSet set, UpdateTestCaseRequest request, string today)
    {
        var found = LiveCase(set, request.Id);

        if (!found.Ok)
        {
            return Outcome<ChangedTestCase>.Failure(found.Problem);
        }

        var record = found.Value.Record;

        if (StaleProblem(record, request.BasedOn) is { } stale)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Conflict(stale));
        }

        var content = Merged(record.Content, request);
        var problem = TestCaseChecks.ContentProblem(content);

        if (problem is not null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Invalid(problem));
        }

        var textChanged = !TestCaseRender.SameText(record.Content, content);
        var activates = request.Activate == true && record.Status == TestCaseStatus.Draft;

        if (!textChanged && !activates)
        {
            return Outcome<ChangedTestCase>.Success(new ChangedTestCase(found.Value.Path, record.Id, "unchanged"));
        }

        var status = activates ? TestCaseStatus.Active : RedraftedStatus(record, request, textChanged);

        set.ReplaceRecord(found.Value, Edited(record, content, status, request.ChangeReason, today, set.EolOf(found.Value.Path)));

        return Outcome<ChangedTestCase>.Success(new ChangedTestCase(found.Value.Path, record.Id, "updated"));
    }

    private static Outcome<ChangedTestCase> Retire(TestCaseNoteSet set, RetireTestCaseRequest request, string today)
    {
        var found = LiveCase(set, request.Id);

        if (!found.Ok)
        {
            return Outcome<ChangedTestCase>.Failure(found.Problem);
        }

        if (request.ByAgent == true && AgentRetirementProblem(found.Value.Record) is { } refused)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Invalid(refused));
        }

        if (request.ReplacedBy is not null && set.Find(request.ReplacedBy) is null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.NotFound($"{set.Key} has no case {request.ReplacedBy} to replace {request.Id}."));
        }

        set.ReplaceRecord(found.Value, TestCaseEdits.Retired(found.Value.Record.Text, request.Reason, request.ReplacedBy, today, set.EolOf(found.Value.Path)));

        return Outcome<ChangedTestCase>.Success(new ChangedTestCase(found.Value.Path, request.Id, "retired"));
    }

    private static string Edited(TestCaseRecord record, TestCaseText content, string? status, string reason, string today, string eol)
    {
        var text = TestCaseEdits.WithContent(record.Text, content, eol);

        text = status is null ? text : TestCaseEdits.WithStatusWord(text, status, eol);

        return TestCaseEdits.WithUpdated(text, today, reason, eol);
    }

    // A person approves what a case checks: an agent's text change of an Active case makes it a Draft again (KI-046).
    private static string? RedraftedStatus(TestCaseRecord record, UpdateTestCaseRequest request, bool textChanged)
    {
        return request.ByAgent == true && textChanged && record.Status == TestCaseStatus.Active ? TestCaseStatus.Draft : null;
    }

    private static string? StaleProblem(TestCaseRecord record, string? basedOn)
    {
        if (basedOn is null || basedOn == TestCaseVersion.Of(record.Text))
        {
            return null;
        }

        return $"{record.Id} changed since it was read (version {basedOn}, now {TestCaseVersion.Of(record.Text)}): read it again and redo the change on its text now.";
    }

    private static string? AgentRetirementProblem(TestCaseRecord record)
    {
        var isAgentDraft = record.Status == TestCaseStatus.Draft && record.Origin == AgentOrigin;

        return isAgentDraft ? null : $"{record.Id} is {record.Status}, origin {record.Origin}: an agent retires only a Draft an agent wrote; ask a person to retire it.";
    }

    private static Outcome<LocatedTestCase> LiveCase(TestCaseNoteSet set, string id)
    {
        var found = set.Find(id);

        if (found is null)
        {
            return Outcome<LocatedTestCase>.Failure(Problem.NotFound($"{set.Key} has no case {id}."));
        }

        return found.Record.Status == TestCaseStatus.Retired ? Outcome<LocatedTestCase>.Failure(Problem.Conflict($"{id} in {found.Path} is already retired.")) : Outcome<LocatedTestCase>.Success(found);
    }

    // What the request sends replaces that part; the rest stays as the note holds it.
    private static TestCaseText Merged(TestCaseText current, UpdateTestCaseRequest request)
    {
        return TestCaseRender.TextOf(request.Title ?? current.Title, request.Criterion ?? current.Criterion, request.Source ?? current.Source, request.Data ?? current.Data, request.Steps ?? current.Steps, request.Expected ?? current.Expected);
    }

    private static string? UpdateProblem(UpdateTestCaseRequest request)
    {
        var fields = new[] { request.Title, request.Criterion, request.Source, request.Data, request.Expected };

        if ((TestCaseChecks.RepoProblem(request.Repo) ?? TestCaseChecks.IdProblem(request.Id)) is { } problem)
        {
            return problem;
        }

        if (fields.All(field => field is null) && request.Steps is null && request.Activate != true)
        {
            return "send what to change: a field, the steps, or activate.";
        }

        if (request.ByAgent == true && AgentUpdateProblem(request) is { } agentProblem)
        {
            return agentProblem;
        }

        return string.IsNullOrWhiteSpace(request.ChangeReason) ? "a change of a case needs its reason (changeReason)." : null;
    }

    private static string? AgentUpdateProblem(UpdateTestCaseRequest request)
    {
        if (request.Activate == true)
        {
            return "an agent doesn't approve a Draft: a person activates it.";
        }

        return string.IsNullOrWhiteSpace(request.BasedOn) ? "an agent's change needs basedOn: the case's version as testSuite_read gave it." : null;
    }

    private static string? RetireProblem(RetireTestCaseRequest request)
    {
        if ((TestCaseChecks.RepoProblem(request.Repo) ?? TestCaseChecks.IdProblem(request.Id)) is { } problem)
        {
            return problem;
        }

        if (string.IsNullOrWhiteSpace(request.Reason))
        {
            return "a retired case needs its reason.";
        }

        return request.ReplacedBy is not null && (TestCaseChecks.IdProblem(request.ReplacedBy) is not null || request.ReplacedBy == request.Id) ? $"{request.ReplacedBy} isn't the id of another case." : null;
    }
}
