using PowerLoom.Features.Schedule.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Schedule;

// How many agent runs go in parallel: the saved setting (Configuration → Agents → Parallel runs); else what the runner
// reports, which is its .env default (the API doesn't get that variable); else one.
public sealed class CapacityReader(PowerLoomDbContext db, IRunnerClient runner)
{
    private const string OperationsKey = "operations";

    public async Task<Capacity> ReadAsync(CancellationToken cancellation)
    {
        var saved = await GlobalSettings.ReadAsync<SavedCapacity>(db, OperationsKey, cancellation);

        if (saved?.MaxParallelRuns is int set and >= 1)
            return new Capacity(set, CapacitySources.Saved);

        var health = await runner.HealthAsync(cancellation);

        if (health.MaxParallelRuns is int reported and >= 1)
            return new Capacity(reported, CapacitySources.Runner);

        return new Capacity(1, CapacitySources.Fallback);
    }
}
