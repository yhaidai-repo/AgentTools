using PowerLoom.Persistence.Enums;
using Wolverine.Persistence.Sagas;

namespace PowerLoom.Features.Agents.AgentRun;

// The runner's one callback: the run ended (it ended the task itself: done, open again, blocked).
public sealed record AgentRunCompleted([property: SagaIdentity] string TaskId, long? RunId, RunOutcome Outcome, string? Error)
{
    // The runner reports a task it handed back without starting a run (a provider's usage limit, a pause, the budget, a missing
    // connection) as aborted with no run id.
    public bool IsStartRefused => RunId is null && Outcome == RunOutcome.Aborted;

    // The runner's job threw before it could report a run: its task may not have been ended.
    public bool IsRunnerFailure => RunId is null && Outcome == RunOutcome.Failed;
}
