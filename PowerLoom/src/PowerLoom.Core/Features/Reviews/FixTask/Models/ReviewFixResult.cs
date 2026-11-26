namespace PowerLoom.Features.Reviews.FixTask.Models;

// What `review.createFixTask` made: the fix task, the PBI it belongs to, the PR's branch, the comments and linked work items it lists and the open ones left out
// because an open fix task has them already (each with that task), and the ones that didn't fit the task's budget: they stay open with no task and
// the next fix task takes them.
public sealed record ReviewFixResult(string TaskId, int PbiId, string Branch, IReadOnlyList<string> Comments, IReadOnlyList<int> WorkItems, IReadOnlyList<ReviewFixSkipped> Skipped, IReadOnlyList<string> LeftOut);
