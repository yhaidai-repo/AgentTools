namespace PowerLoom.Features.Reviews.Models;

// `Note`: what the queue's head check said (the head moved, or Azure DevOps couldn't be asked); null when nothing.
public sealed record ReviewOutcome(int PrId, string Value, string? Note = null);
