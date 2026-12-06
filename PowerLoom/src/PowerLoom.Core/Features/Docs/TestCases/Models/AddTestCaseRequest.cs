namespace PowerLoom.Features.Docs.TestCases.Models;

// One case a person, chat or agent adds: Active, origin hand, unless `Draft` is true. `Origin` is hand (the default) or agent (added by an agent's tool); a case an agent adds is always a Draft. `FeatureNotes` (vault paths) are needed only for a feature that has no note yet.
public sealed record AddTestCaseRequest(
    string Repo,
    string Feature,
    IReadOnlyList<string>? FeatureNotes,
    string Title,
    string Criterion,
    string Source,
    IReadOnlyList<string> Steps,
    string? Data,
    string Expected,
    bool? Draft = null,
    string? Origin = null);
