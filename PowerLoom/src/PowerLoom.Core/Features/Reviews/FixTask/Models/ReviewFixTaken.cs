namespace PowerLoom.Features.Reviews.FixTask.Models;

// The comments a fix task takes within its budget, and the free open ones left for the next task.
public sealed record ReviewFixTaken(IReadOnlyList<ReviewFixCandidate> Taken, IReadOnlyList<ReviewFixCandidate> LeftOut);
