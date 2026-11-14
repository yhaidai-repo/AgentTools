namespace PowerLoom.Features.Reviews.FixTask.Models;

// An open fix task of a review: its id and the comment ids its note carries.
public sealed record OpenFixTask(string Id, IReadOnlyList<string> CommentIds);
