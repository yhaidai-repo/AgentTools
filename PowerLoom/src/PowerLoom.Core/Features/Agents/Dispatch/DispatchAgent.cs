namespace PowerLoom.Features.Agents.Dispatch;

// The agent's schedule or "Run now": its open tasks go through the validator and the valid ones to the runner. A person's run
// (Run now, agent_run) is Explicit: it also starts the tasks a person starts by hand (TaskActions.StartedByHand, the fix task);
// the schedule and the flow engine leave those open. With a TaskId a person starts that one task (the review page's Start on a fix
// task) and no other task of the agent: the dispatch is Explicit by itself. Recheck counts the follow-up passes a dispatch schedules
// while a task waits for its previous run's saga to end (0 for every other dispatch).
public sealed record DispatchAgent(string AgentId, bool Explicit = false, string? TaskId = null, int Recheck = 0);
