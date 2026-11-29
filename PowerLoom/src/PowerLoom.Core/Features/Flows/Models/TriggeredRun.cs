using PowerLoom.Contracts;

namespace PowerLoom.Features.Flows.Models;

// The sync event an execution is started for (internal: not part of the API). A pull request event has the run create the
// review task the PR sync would have queued, for the flow's first agent; a mail event has the run create a task whose instruction is the mail's subject, with the mail attached; a new draft makes a docs task naming the draft (no PBI); a bug or an ADO Task is a PBI target.
public sealed record TriggeredRun(long EventId, string Trigger, SyncTriggerPayload Payload, string SubjectKey = "")
{
    public bool IsPullRequest => FlowTriggers.IsPullRequest(Trigger);

    // A mail makes its own task, with the mail attached (it names no PBI).
    public bool IsMail => FlowTriggers.IsMail(Trigger);

    // A draft makes its own docs task, one draft per task (it names no PBI).
    public bool IsDraft => FlowTriggers.IsDraft(Trigger);

    // A tick makes a task named after the flow and the date (no PBI).
    public bool IsSchedule => FlowTriggers.IsSchedule(Trigger);
}
