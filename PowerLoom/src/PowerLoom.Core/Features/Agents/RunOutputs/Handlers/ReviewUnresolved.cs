using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Agents.RunOutputs.Handlers;

public static class ReviewUnresolved
{
    // The comments that still wait for a decision, nits included.
    public static Task<int> CountAsync(PowerLoomDbContext db, int prId, CancellationToken cancellation)
    {
        return db.ReviewComments.CountAsync(row => row.PrId == prId && (row.Status == ReviewCommentStatus.Open || row.Status == ReviewCommentStatus.Answered), cancellation);
    }
}
