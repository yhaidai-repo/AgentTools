namespace PowerLoom.Features.Reviews.FixTask.Models;

// The ids of the open comments and linked work items a fix task takes, the ones an open fix task already has, and the free ones that didn't fit its budget.
public sealed record ReviewFixSelection(IReadOnlyList<string> Ids, IReadOnlyList<ReviewFixSkipped> Skipped, IReadOnlyList<string> LeftOut);
