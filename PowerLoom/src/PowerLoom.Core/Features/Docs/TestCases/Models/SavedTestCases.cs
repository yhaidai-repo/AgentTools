namespace PowerLoom.Features.Docs.TestCases.Models;

// What a save did: each case's id in the order sent (null for a refused one), and the cases and results refused with the reason.
public sealed record SavedTestCases(IReadOnlyList<string?> Ids, IReadOnlyList<RefusedTestCase> Refused, IReadOnlyList<RefusedTestCase> RefusedResults);
