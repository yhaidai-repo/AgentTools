namespace PowerLoom.Features.Reviews.FixTask.Models;

// RunId is the run of a flow's Coordinator that starts the task for its execution (review_fix); a person's or a chat's call leaves it out.
public sealed record ReviewFixTaskRequest(string Vault, long? RunId = null);
