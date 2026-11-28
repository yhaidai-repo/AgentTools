namespace PowerLoom.Features.Agents.RunOutputs.Models;

// A PR's open and answered review comments: all of them (they keep the review active) and those that block merge approval.
public sealed record UnresolvedCommentCounts(int Unresolved, int Blocking);
