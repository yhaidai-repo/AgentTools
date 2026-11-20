using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Reviews.Models;

// A branch review to find or add: the branch and the base it is diffed against with their heads, the PBIs it links, and the
// origin of its row (PullRequestOrigin: local-repo for a branch of a local repo, runner for a branch in the runner's clone).
public sealed record NewBranchReview(string Vault, string Origin, Repo Repo, string Branch, string BranchHead, string Base, string BaseHead, List<int> Pbis);
