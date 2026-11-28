using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

public static class ReviewUnresolved
{
    // The comments that still wait for a decision, nits included. Only blocker and major ones block merge approval; minor and
    // nit are suggestions (the same rule as BLOCKING_SEVERITIES in @powerloom/db).
    public static async Task<UnresolvedCommentCounts> CountAsync(PowerLoomDbContext db, int prId, CancellationToken cancellation)
    {
        var counts = await db.ReviewComments
            .Where(row => row.PrId == prId && (row.Status == ReviewCommentStatus.Open || row.Status == ReviewCommentStatus.Answered))
            .GroupBy(row => row.PrId)
            .Select(group => new UnresolvedCommentCounts(group.Count(), group.Count(row => row.Severity == ReviewSeverity.Blocker || row.Severity == ReviewSeverity.Major)))
            .SingleOrDefaultAsync(cancellation);

        return counts ?? new UnresolvedCommentCounts(0, 0);
    }
}
