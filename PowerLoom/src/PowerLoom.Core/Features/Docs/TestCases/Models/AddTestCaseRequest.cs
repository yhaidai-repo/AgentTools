namespace PowerLoom.Features.Docs.TestCases.Models;

// One case a person or a chat adds: Active, origin hand. `FeatureNotes` (vault paths) are needed only for a feature that has no note yet.
public sealed record AddTestCaseRequest(
    string Repo,
    string Feature,
    IReadOnlyList<string>? FeatureNotes,
    string Title,
    string Criterion,
    string Source,
    IReadOnlyList<string> Steps,
    string? Data,
    string Expected);
