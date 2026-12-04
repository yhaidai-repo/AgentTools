namespace PowerLoom.Features.Docs.TestCases.Models;

// A change to one case: what is sent replaces that part, what is left out stays. `Activate` makes a Draft case Active; `ChangeReason` goes
// on the status line.
public sealed record UpdateTestCaseRequest(
    string Repo,
    string Id,
    string? Title,
    string? Criterion,
    string? Source,
    IReadOnlyList<string>? Steps,
    string? Data,
    string? Expected,
    bool? Activate,
    string ChangeReason);
