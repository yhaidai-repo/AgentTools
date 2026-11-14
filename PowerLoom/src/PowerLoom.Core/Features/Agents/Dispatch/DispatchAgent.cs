namespace PowerLoom.Features.Agents.Dispatch;

// The agent's schedule or "Run now": its open tasks go through the validator and the valid ones to the runner. A person's run
// (Run now, agent_run) is Explicit: it also starts the tasks a person starts by hand (TaskActions.StartedByHand, the fix task);
// the schedule and the flow engine leave those open.
public sealed record DispatchAgent(string AgentId, bool Explicit = false);
