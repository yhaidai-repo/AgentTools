namespace PowerLoom.Features.Docs.TestCases.Models;

// The note and case a change touched, and what happened: added, merged, updated, unchanged or retired.
public sealed record ChangedTestCase(string Path, string Id, string Change);
