namespace PowerLoom.Features.Docs.TestCases.Models;

// The note and case a change touched, and what happened: added, merged, merged-draft (merged into a case that stays Draft until a person
// activates it), updated, unchanged or retired.
public sealed record ChangedTestCase(string Path, string Id, string Change);
