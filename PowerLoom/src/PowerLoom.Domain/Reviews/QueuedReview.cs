namespace PowerLoom.Domain.Reviews;

// A review task queued for a pull request: its id, and what the head check had to say (null: nothing).
public sealed record QueuedReview(string TaskId, string? Note);
