using PowerLoom.Contracts;
using PowerLoom.Features.Docs.TestCases.Models;

namespace PowerLoom.Features.Docs.TestCases;

// The writer of a repo's test cases that saves a run's cases and results and adds a person's case (PowerLoom's single write API; the runner
// and the web never write a note; TestCaseEditor changes the cases already there). A case or result that can't be written is refused on its
// own with the reason; the others are saved. The same save twice writes nothing the second time.
public sealed class TestCases(TestCaseNoteStore store)
{
    private const string HandOrigin = "hand";
    private const string AgentOrigin = "agent";

    public async Task<Outcome<SavedTestCases>> SaveAsync(string vault, SaveTestCasesRequest request, CancellationToken cancellation)
    {
        var cases = request.Cases ?? [];
        var results = request.Results ?? [];
        var problem = TestCaseChecks.SaveProblem(request.Repo, cases.Count, results.Count);

        if (problem is not null)
        {
            return Outcome<SavedTestCases>.Failure(Problem.Invalid(problem));
        }

        var existingNotes = store.ExistingNotes(vault, cases.SelectMany(draft => draft.FeatureNotes ?? []));
        var today = store.Today();

        return await store.ChangeAsync(vault, request.Repo, set => Outcome<SavedTestCases>.Success(Save(set, cases, results, existingNotes, today)), cancellation);
    }

    public async Task<Outcome<ChangedTestCase>> AddAsync(string vault, AddTestCaseRequest request, CancellationToken cancellation)
    {
        var draft = DraftOf(request);
        var problem = TestCaseChecks.RepoProblem(request.Repo) ?? TestCaseChecks.AddOriginProblem(request.Origin) ?? TestCaseChecks.DraftProblem(draft);

        if (problem is not null)
        {
            return Outcome<ChangedTestCase>.Failure(Problem.Invalid(problem));
        }

        var existingNotes = store.ExistingNotes(vault, draft.FeatureNotes ?? []);
        var today = store.Today();

        return await store.ChangeAsync(vault, request.Repo, set => Added(TestCaseNotes.Place(set, draft, existingNotes, today, mergeActivates: false)), cancellation);
    }

    // Cases first, so a result can name a case the same save adds by its identity.
    private static SavedTestCases Save(TestCaseNoteSet set, IReadOnlyList<TestCaseDraftRequest> cases, IReadOnlyList<TestCaseResultRequest> results, IReadOnlySet<string> existingNotes, string today)
    {
        var placed = cases.Select(draft => PlaceChecked(set, draft, existingNotes, today)).ToList();
        var refusedResults = results.Select((result, index) => new RefusedTestCase(index, TestCaseChecks.ResultProblem(result) ?? TestCaseNotes.WithResult(set, result) ?? "")).ToList();
        var refused = placed.Select((place, index) => new RefusedTestCase(index, place.Refusal ?? "")).ToList();

        return new SavedTestCases(placed.Select(place => place.Id).ToList(), Reasoned(refused), Reasoned(refusedResults));
    }

    private static PlacedTestCase PlaceChecked(TestCaseNoteSet set, TestCaseDraftRequest draft, IReadOnlySet<string> existingNotes, string today)
    {
        var problem = TestCaseChecks.DraftProblem(draft);

        return problem is null ? TestCaseNotes.Place(set, draft, existingNotes, today) : TestCaseNotes.Refused(problem);
    }

    private static List<RefusedTestCase> Reasoned(IEnumerable<RefusedTestCase> entries) => entries.Where(entry => entry.Reason.Length > 0).ToList();

    private static Outcome<ChangedTestCase> Added(PlacedTestCase placed)
    {
        return placed.Refusal is null ? Outcome<ChangedTestCase>.Success(new ChangedTestCase(placed.Path!, placed.Id!, placed.Change)) : Outcome<ChangedTestCase>.Failure(Problem.Invalid(placed.Refusal));
    }

    private static TestCaseDraftRequest DraftOf(AddTestCaseRequest request)
    {
        var origin = request.Origin ?? HandOrigin;
        var ran = request.Draft != true && origin != AgentOrigin;

        return new TestCaseDraftRequest(null, request.Feature, request.FeatureNotes, request.Title, request.Criterion, request.Source, request.Steps, request.Data, request.Expected, origin, null, null, null, ran);
    }
}
