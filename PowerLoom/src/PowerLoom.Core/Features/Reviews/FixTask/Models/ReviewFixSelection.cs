namespace PowerLoom.Features.Reviews.FixTask.Models;

// The ids of the open comments a fix task takes, the open ones an open fix task already has, and the free ones that didn't fit its budget (their ids).
public sealed record ReviewFixSelection(IReadOnlyList<string> Comments, IReadOnlyList<ReviewFixSkipped> Skipped, IReadOnlyList<string> LeftOut);
