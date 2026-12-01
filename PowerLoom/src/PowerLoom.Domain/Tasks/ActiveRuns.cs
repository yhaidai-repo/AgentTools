using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Domain.Tasks;

// A task in progress with no run that hasn't ended is only claimed: its start waits for the runner (a queued start, the runner's
// checks before the run, a daily budget hold that hands it back), and no agent works on it (bug 9000020).
public static class ActiveRuns
{
    public static Task<bool> AnyAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        return db.AgentRuns.AnyAsync(run => run.ItemId == taskId && run.EndedAt == null, cancellation);
    }
}
