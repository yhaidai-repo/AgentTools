namespace PowerLoom.Features.Agents.Dispatch.Models;

// Where a task stands in the dispatch order (OpenAgentTasks): each part is 0 when it puts the task first, then the task's own values; the id breaks
// a tie. A walk that stops carries the key of the last task it checked, and the next message starts after it.
public sealed record OpenTaskKey(int Hand, int PriorityMissing, short Priority, int OutsideSprint, int NoBacklog, double Backlog, DateTime CreatedAt, string Id);
