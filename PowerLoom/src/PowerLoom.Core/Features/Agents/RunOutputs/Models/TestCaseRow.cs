namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record TestCaseRow(int AdoId, string Title, string State, int? Priority, int Rev, string StepsMd, string? Parameters);
