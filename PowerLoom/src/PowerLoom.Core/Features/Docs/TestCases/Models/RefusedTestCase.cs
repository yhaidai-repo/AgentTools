namespace PowerLoom.Features.Docs.TestCases.Models;

// A case or result of a save that was not written: its index in the list sent, and why.
public sealed record RefusedTestCase(int Index, string Reason);
