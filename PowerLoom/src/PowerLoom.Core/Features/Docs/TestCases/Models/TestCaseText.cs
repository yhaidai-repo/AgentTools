namespace PowerLoom.Features.Docs.TestCases.Models;

// The text of a case a person reads and a run may change: everything but its status line, `Last result` line and marker.
public sealed record TestCaseText(string Title, string Criterion, string Source, string Data, IReadOnlyList<string> Steps, string Expected);
