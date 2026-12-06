namespace PowerLoom.Features.Docs.TestCases.Models;

// A change to one case: what is sent replaces that part, what is left out stays. `Activate` makes a Draft case Active; `ChangeReason` goes
// on the status line. `BasedOn` is the version of the case the caller read: another version now is refused. `ByAgent` marks an agent's
// change (KI-046): it needs `BasedOn`, never activates, and a text change sends an Active case back to Draft for a person to approve again.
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
    string ChangeReason,
    string? BasedOn = null,
    bool? ByAgent = null);
