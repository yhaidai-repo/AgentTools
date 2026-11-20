namespace PowerLoom.Domain.Reviews.Models;

// The branch review's id, and whether this call added it (false: it was there already).
public sealed record BranchReviewFound(int PrId, bool Added);
