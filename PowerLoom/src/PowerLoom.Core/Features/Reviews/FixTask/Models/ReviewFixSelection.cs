namespace PowerLoom.Features.Reviews.FixTask.Models;

// The open comments a fix task takes, and the open ones an open fix task already has.
public sealed record ReviewFixSelection(IReadOnlyList<ReviewFixComment> Comments, IReadOnlyList<ReviewFixSkipped> Skipped);
