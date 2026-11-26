namespace PowerLoom.Features.Pbis.WorkBranch.Models;

// `Base`: null leaves the base as it is, empty clears it (the repo's base, or a question for a hot-fix), a branch name sets it.
public sealed record SaveWorkBranchRequest(string Branch, string? Base = null);
