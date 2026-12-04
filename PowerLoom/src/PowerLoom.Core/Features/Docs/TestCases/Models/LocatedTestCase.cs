namespace PowerLoom.Features.Docs.TestCases.Models;

// A case and the note it sits in.
public sealed record LocatedTestCase(string Path, TestCaseRecord Record);
