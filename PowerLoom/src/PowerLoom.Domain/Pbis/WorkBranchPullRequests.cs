using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Domain.Pbis;

// A PBI with an active pull request is worked on that pull request's source branch (KI-030, WWW-060): a run on another branch builds the
// fixes where the pull request never sees them. PowerLoom answers the active pull requests of the PBI's family with their repo, and the run
// pauses when one in the repo it works in comes from another branch (agents' workHold). Once the branch is right, the runner brings it to
// the pushed tip before each run and refuses one pushed to on both sides, so the run's HEAD is the pull request's.
public static class WorkBranchPullRequests
{
    // Pull requests in Azure DevOps that the sync or a person brought in; branch reviews and the runner's own have no pull request to follow.
    private static readonly string[] AdoOrigins = [PullRequestOrigin.Sync, PullRequestOrigin.User];

    public static async Task<List<PullRequestSource>> ActiveAsync(PowerLoomDbContext db, int[] adoIds, CancellationToken cancellation)
    {
        var rows = await db.PullRequests.FromSql($"""
            select * from pull_request
            where is_listed and origin = any({AdoOrigins}) and source_ref like 'refs/heads/%'
              and exists (select 1 from jsonb_array_elements_text(work_item_ids) linked where linked::int = any({adoIds}))
            """).AsNoTracking().OrderBy(row => row.Id).Select(row => new { row.Id, row.RepoName, row.SourceRef }).ToListAsync(cancellation);

        return rows.Select(row => new PullRequestSource(row.Id, row.RepoName, BranchRefs.NameOf(row.SourceRef))).ToList();
    }
}
