namespace PowerLoom.Features.Docs.TestCases.Models;

// One case as a run (or a person) sends it. `Id` names a case already saved; without it the case is matched by `Identity` (the run's
// marker, so a retried save adds nothing), then by the same title and criterion among the feature's active cases, else it is new.
// `FeatureNotes` (vault paths) are needed only when the feature has no note yet. A change of an existing case's text carries `BasedOn`, the
// version of the case the run read, and `ChangeReason`. `Ran` true makes a Draft case Active.
public sealed record TestCaseDraftRequest(
    string? Id,
    string Feature,
    IReadOnlyList<string>? FeatureNotes,
    string Title,
    string Criterion,
    string Source,
    IReadOnlyList<string> Steps,
    string? Data,
    string Expected,
    string Origin,
    string? Identity,
    string? BasedOn,
    string? ChangeReason,
    bool Ran);
