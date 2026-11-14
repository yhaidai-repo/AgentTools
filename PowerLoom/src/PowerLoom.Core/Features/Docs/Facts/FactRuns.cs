using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.Facts;

// The agent run behind a fact proposal or a review's fact change: it exists and works in the vault (an unknown run would fail the link to it).
public static class FactRuns
{
    public static async Task<string?> ProblemAsync(PowerLoomDbContext db, string vault, long? runId, CancellationToken cancellation)
    {
        if (runId is null)
            return null;

        var run = await db.AgentRuns.AsNoTracking().Where(row => row.Id == runId).Select(row => new { row.ItemId }).SingleOrDefaultAsync(cancellation);

        if (run is null)
            return "runId is not an agent run.";

        var itemVault = run.ItemId is null ? vault : await db.LocalItems.AsNoTracking().Where(item => item.Id == run.ItemId).Select(item => item.Vault).SingleOrDefaultAsync(cancellation);

        return itemVault == vault ? null : "The run is not in this vault.";
    }
}
