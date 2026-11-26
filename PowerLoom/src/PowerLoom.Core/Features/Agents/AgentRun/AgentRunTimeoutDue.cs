using Wolverine.Persistence.Sagas;

namespace PowerLoom.Features.Agents.AgentRun;

// The timeout of the run that is open now: AgentRunTimedOutHandler found its attempt on the saga's row.
public sealed record AgentRunTimeoutDue([property: SagaIdentity] string TaskId, Guid Attempt);
