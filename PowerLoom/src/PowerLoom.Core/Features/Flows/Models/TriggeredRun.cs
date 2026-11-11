using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Models;

// The sync event an execution is started for (internal: not part of the API). A pull request event has the run create the
// review task the PR sync would have queued, for the flow's first agent; a bug or an ADO Task is a PBI target.
public sealed record TriggeredRun(long EventId, string Trigger, SyncTriggerPayload Payload, string SubjectKey = "")
{
    public bool IsPullRequest => FlowTriggers.IsPullRequest(Trigger);
}
