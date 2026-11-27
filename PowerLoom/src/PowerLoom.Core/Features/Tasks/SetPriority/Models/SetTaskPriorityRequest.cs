namespace PowerLoom.Features.Tasks.SetPriority.Models;

// Null clears the task's priority.
public sealed record SetTaskPriorityRequest(int? Priority);
