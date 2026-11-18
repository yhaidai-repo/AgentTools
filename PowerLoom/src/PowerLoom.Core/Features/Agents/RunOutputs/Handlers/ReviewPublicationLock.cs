using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

// A review's records are written one run at a time, and never into a review that is gone or closed: the code_review row
// is locked until the step's transaction ends.
public static class ReviewPublicationLock
{
    public static async Task<Problem?> AcquireAsync(PowerLoomDbContext db, int prId, CancellationToken cancellation)
    {
        var statuses = await db.Database.SqlQuery<string>($"select status::text as \"Value\" from code_review where pr_id = {prId} for update").ToListAsync(cancellation);

        if (statuses.Count == 0)
            return Problem.NotFound($"Review {prId} no longer exists; publication refused.");

        return statuses[0] == "closed" ? Problem.Conflict($"Review {prId} is closed; publication refused.") : null;
    }
}
