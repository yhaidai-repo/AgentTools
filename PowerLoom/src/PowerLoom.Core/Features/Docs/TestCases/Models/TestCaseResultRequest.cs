namespace PowerLoom.Features.Docs.TestCases.Models;

// The result of one case in a run, for its `Last result` line: the case by `Id`, or by `Identity` for a case the same save adds.
// `Verdict` is pass, fail, blocked or not_run; `Date` yyyy-MM-dd; `Build` the build or commit tested; `RunId` RUN-<n>; `Bug` the bug filed.
public sealed record TestCaseResultRequest(string? Id, string? Identity, string Verdict, string Date, string Build, string RunId, string? Bug);
