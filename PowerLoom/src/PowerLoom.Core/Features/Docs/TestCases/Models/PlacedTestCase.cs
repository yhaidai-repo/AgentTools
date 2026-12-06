namespace PowerLoom.Features.Docs.TestCases.Models;

// Where a draft went: its case id and note, and what happened (added, merged, merged-draft, updated, unchanged), or why it was refused.
public sealed record PlacedTestCase(string? Id, string? Path, string Change, string? Refusal);
