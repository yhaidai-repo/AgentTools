namespace PowerLoom.Features.Agents.Dispatch;

// The reason the agent-runner gives a task it refused to start because runs in progress reserve the agent's daily budget (the text
// of AgentUsage's RESERVATION_HOLD_REASON). The reservation is released when such a run ends, so the task can start then; a task held
// because the spend itself reached the budget carries another reason and waits for the next day.
public static class BudgetHold
{
    public const string ReservationMarker = "runs in progress hold";
}
