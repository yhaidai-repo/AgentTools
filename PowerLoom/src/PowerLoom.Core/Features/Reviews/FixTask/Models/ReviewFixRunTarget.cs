using PowerLoom.Features.Flows.Coordinator.Models;

namespace PowerLoom.Features.Reviews.FixTask.Models;

// Where a Coordinator's run puts the review's fix task: its execution, the run that asked, and the agent of the flow's node that handles fix tasks.
public sealed record ReviewFixRunTarget(CoordinatedExecution Execution, long RunId, string AgentId);
