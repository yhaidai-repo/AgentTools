namespace PowerLoom.Features.Docs.TestCases.Models;

// A case taken out of use, with the reason, and the case that now covers it when there is one. `ByAgent` marks an agent's retirement, which
// may take only a Draft an agent wrote (KI-046).
public sealed record RetireTestCaseRequest(string Repo, string Id, string Reason, string? ReplacedBy, bool? ByAgent = null);
