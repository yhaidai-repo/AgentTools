namespace PowerLoom.Features.Agents.RunOutputs.Models;

public sealed record TestCasesOutput(int PbiId, List<TestCaseRow> Cases);
