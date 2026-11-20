using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Reviews;
using PowerLoom.Domain.Reviews.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A review with no pull request asks for the review of its PBI's work branch in the runner's clone (origin runner): PowerLoom finds
// the branch review of that repo and branch or adds it, and answers its id, which the run records on its task so that later runs reuse it.
public sealed class BranchReviewOutputHandler : IRunOutputHandler
{
    public string Kind => "branch-review";

    public bool NeedsRun => false;

    public bool IsJournaled => false;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<BranchReviewOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var request = read.Value;
        var branch = BranchRefs.NameOf(request.Branch);
        var baseBranch = BranchRefs.NameOf(request.Base);

        if (branch.Length == 0 || baseBranch.Length == 0 || branch == baseBranch)
            return Outcome<AppliedOutput>.Failure(Problem.Invalid("A branch review needs a branch and a different base branch."));

        var repo = await context.Db.Repos.FirstOrDefaultAsync(row => row.Vault == request.Vault && row.Name == request.Repo && !row.Excluded, cancellation);

        if (repo is null)
            return Outcome<AppliedOutput>.Failure(Problem.NotFound($"{request.Repo} isn't an enabled repository of {request.Vault}."));

        var pbis = await LinkedPbisAsync(context.Db, request, branch, cancellation);

        return pbis.Ok ? await FindOrAddAsync(context.Db, request, NewReview(request, repo, branch, baseBranch, pbis.Value!), cancellation) : Outcome<AppliedOutput>.Failure(pbis.Problem!);
    }

    private static Task<Outcome<List<int>>> LinkedPbisAsync(PowerLoomDbContext db, BranchReviewOutput request, string branch, CancellationToken cancellation)
    {
        return BranchPbis.LinkAsync(db, request.Vault, request.PbiId?.ToString(), branch, cancellation);
    }

    private static NewBranchReview NewReview(BranchReviewOutput request, Repo repo, string branch, string baseBranch, List<int> pbis)
    {
        return new NewBranchReview(request.Vault, PullRequestOrigin.Runner, repo, branch, request.BranchHead, baseBranch, request.BaseHead, pbis);
    }

    private static async Task<Outcome<AppliedOutput>> FindOrAddAsync(PowerLoomDbContext db, BranchReviewOutput request, NewBranchReview review, CancellationToken cancellation)
    {
        var found = await BranchReviews.FindOrAddAsync(db, review, cancellation);
        var subject = JsonSerializer.Serialize(new { prId = found.PrId, commit = request.BranchHead });

        await db.Database.ExecuteSqlAsync($"update local_item set data = coalesce(data, '{{}}'::jsonb) || {subject}::jsonb where id = {request.TaskId}", cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(new { prId = found.PrId, added = found.Added }));
    }
}
