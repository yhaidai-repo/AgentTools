using PowerLoom.Contracts;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// Changes to cases already in a repo's notes, by a person or a chat: an edit of one case's text (or its approval, Draft to Active), and
// taking a case out of use. Each runs under the repo's id lock, reads the notes as they are now, changes only the record it names and keeps the
// note's line endings; a case that is missing or already retired writes nothing.
public sealed class TestCaseEditor(TestCaseNoteStore store)
{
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

        set.ReplaceRecord(found.Value, Edited(record, content, activates, request.ChangeReason, today, set.EolOf(found.Value.Path)));

        return Outcome<ChangedTestCase>.Success(new ChangedTestCase(found.Value.Path, record.Id, "updated"));
    }

    private static Outcome<ChangedTestCase> Retire(TestCaseNoteSet set, RetireTestCaseRequest request, string today)
    {
        var found = LiveCase(set, request.Id);

        if (!found.Ok)
        {
            return Outcome<ChangedTestCase>.Failure(found.Problem);
        }

        if (request.ReplacedBy is not null && set.Find(request.ReplacedBy) is null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.NotFound($"{set.Key} has no case {request.ReplacedBy} to replace {request.Id}."));
        }

        set.ReplaceRecord(found.Value, TestCaseEdits.Retired(found.Value.Record.Text, request.Reason, request.ReplacedBy, today, set.EolOf(found.Value.Path)));

        return Outcome<ChangedTestCase>.Success(new ChangedTestCase(found.Value.Path, request.Id, "retired"));
    }

    private static string Edited(TestCaseRecord record, TestCaseText content, bool activates, string reason, string today, string eol)
    {
        var text = TestCaseEdits.WithContent(record.Text, content, eol);

        text = activates ? TestCaseEdits.WithStatusWord(text, TestCaseStatus.Active, eol) : text;

        return TestCaseEdits.WithUpdated(text, today, reason, eol);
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

        return string.IsNullOrWhiteSpace(request.ChangeReason) ? "a change of a case needs its reason (changeReason)." : null;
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
