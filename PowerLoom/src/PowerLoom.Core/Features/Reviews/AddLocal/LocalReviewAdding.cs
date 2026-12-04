using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Repos;
using PowerLoom.Domain.Reviews;
using PowerLoom.Domain.Reviews.Models;
using PowerLoom.Features.Reviews.AddLocal.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Features.Reviews.AddLocal;

// Reviews → Add local review (user decision 2026-10-25): a branch of a repo with a checkout in the repos root against a
// base branch, like a pull request without one, and without Azure DevOps. A local repo is that folder; an Azure DevOps
// repo of the catalogue qualifies when a folder of its name is there too (KI-043). The heads are read from the checkout's
// git files; each run reviews the branch's head at its start (a re-run picks up new commits).
public static class LocalReviewAdding
{
    private static readonly string[] UsualBases = ["main", "master"];

    public static async Task<Outcome<AddedLocalReview>> AddAsync(PowerLoomDbContext db, string? reposMount, AddLocalReviewRequest request, CancellationToken cancellation)
    {
        var branch = BranchRefs.NameOf(request.Branch);

        if (branch.Length == 0 || string.IsNullOrWhiteSpace(request.Repo))
            return Outcome<AddedLocalReview>.Failure(Problem.Invalid("Pick a repository with a checkout and name a branch."));

        if (reposMount is null)
            return Outcome<AddedLocalReview>.Failure(Problem.Invalid("The repos folder isn't mounted for PowerLoom (Repos:Mount), so local branches can't be read."));

        var repo = await db.Repos.FirstOrDefaultAsync(row => row.Vault == request.Vault && row.Name == request.Repo.Trim() && !row.Excluded, cancellation);

        if (repo is null)
            return Outcome<AddedLocalReview>.Failure(Problem.NotFound($"{request.Repo} isn't an enabled repository of {request.Vault}."));

        var checkout = Path.Combine(reposMount, repo.Name);

        if (!Directory.Exists(Path.Combine(checkout, ".git")))
            return Outcome<AddedLocalReview>.Failure(Problem.NotFound($"{repo.Name} has no checkout in the repos folder ({checkout}), so its branches can't be read."));

        var branches = BranchesOf(checkout, repo, branch, request.BaseBranch);

        return branches.Ok ? await AddBranchesAsync(db, request, repo, branches.Value!, cancellation) : Outcome<AddedLocalReview>.Failure(branches.Problem!);
    }

    private static Outcome<LocalBranches> BranchesOf(string checkout, Repo repo, string branch, string? baseBranch)
    {
        var head = GitRefs.HeadOf(checkout, branch);

        if (head is null)
            return Outcome<LocalBranches>.Failure(Problem.NotFound($"{repo.Name} has no branch {branch}."));

        var named = BranchRefs.NameOf(baseBranch ?? "");
        var candidates = named.Length > 0 ? [named] : new[] { BranchRefs.NameOf(repo.DefaultBranch ?? "") }.Where(name => name.Length > 0).Concat(UsualBases);
        var found = candidates.Select(name => (Name: name, Head: GitRefs.HeadOf(checkout, name))).FirstOrDefault(candidate => candidate.Head is not null);

        if (found.Head is null)
            return Outcome<LocalBranches>.Failure(Problem.NotFound(named.Length > 0 ? $"{repo.Name} has no branch {named}." : $"Name the base branch: {repo.Name} has no {string.Join(" or ", UsualBases)}."));

        return found.Name == branch ? Outcome<LocalBranches>.Failure(Problem.Invalid($"{branch} is its own base: pick another base branch.")) : Outcome<LocalBranches>.Success(new LocalBranches(branch, head, found.Name, found.Head));
    }

    private static async Task<Outcome<AddedLocalReview>> AddBranchesAsync(PowerLoomDbContext db, AddLocalReviewRequest request, Repo repo, LocalBranches branches, CancellationToken cancellation)
    {
        var pbis = await BranchPbis.LinkAsync(db, request.Vault, request.Pbi, branches.Branch, cancellation);

        if (!pbis.Ok)
            return Outcome<AddedLocalReview>.Failure(pbis.Problem!);

        var review = new NewBranchReview(request.Vault, PullRequestOrigin.LocalRepo, repo, branches.Branch, branches.BranchHead, branches.Base, branches.BaseHead, pbis.Value!);
        var found = await BranchReviews.FindOrAddAsync(db, review, cancellation);

        if (!found.Added)
            return Outcome<AddedLocalReview>.Failure(Problem.Conflict($"Local review {found.PrId} of {branches.Branch} is in Reviews already."));

        var linked = pbis.Value!.Count > 0 ? $", linked to PBI-{pbis.Value[0]}" : ", no linked PBI";

        return Outcome<AddedLocalReview>.Success(new AddedLocalReview(found.PrId, $"Local review {found.PrId} added: {branches.Branch} against {branches.Base} in {repo.Name}{linked}."));
    }
}
