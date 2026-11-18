namespace PowerLoom.Features.Agents.RunOutputs.Models;

// One commit step of a run. `StepKey` is the runner's stable name for the step (`result`, `estimate`, ...) and `RootRunId`
// the run whose commit it belongs to; a retry with the same pair returns the stored result whatever the content. Both are
// null for outputs that replace what they write (they need no journal).
public sealed record RunOutputsRequest(long? RootRunId, string? StepKey, List<RunOutput> Outputs);
