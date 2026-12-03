namespace PowerLoom.Features.Docs.TestCases.Models;

// What a test run saves to one repo's test cases: the cases it planned or changed and the results of the cases it ran (a regression sends
// results only). Each list holds at most 50.
public sealed record SaveTestCasesRequest(string Repo, IReadOnlyList<TestCaseDraftRequest>? Cases, IReadOnlyList<TestCaseResultRequest>? Results);
