namespace PowerLoom.Features.Docs.TestCases.Models;

// A case taken out of use, with the reason, and the case that now covers it when there is one.
public sealed record RetireTestCaseRequest(string Repo, string Id, string Reason, string? ReplacedBy);
