namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A run asks for the branch review of a branch in the runner's clone: the repo by its catalog name, the branch and the base it
// is diffed against with their heads, the PBI it belongs to (null for work without one), and the review task that asked: its data
// gets the review's id and the head, so that a Re-run reviews the same row.
public sealed record BranchReviewOutput(string TaskId, string Vault, string Repo, string Branch, string BranchHead, string Base, string BaseHead, int? PbiId);
