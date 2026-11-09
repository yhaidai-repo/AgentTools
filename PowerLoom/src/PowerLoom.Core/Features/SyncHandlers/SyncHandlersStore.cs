using PowerLoom.Contracts;
using PowerLoom.Features.SyncHandlers.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.SyncHandlers;

// Settings → Sync → "Syncs handled by", per vault (user decision 2026-11-09): the keys `vault:<name>:syncHandler:ado` and
// `vault:<name>:syncHandler:pr`, which the syncs read (VaultSyncHandlers) and the TypeScript side reads too.
public sealed class SyncHandlersStore(PowerLoomDbContext db)
{
    public async Task<SyncHandlersSetting> ReadAsync(string vault, CancellationToken cancellation)
    {
        return new SyncHandlersSetting(
            await VaultSyncHandlers.ReadAsync(db, vault, SyncHandlerKinds.Ado, cancellation),
            await VaultSyncHandlers.ReadAsync(db, vault, SyncHandlerKinds.PullRequests, cancellation));
    }

    public async Task<Outcome<SyncHandlersSetting>> SaveAsync(string vault, SaveSyncHandlersRequest request, CancellationToken cancellation)
    {
        var problem = ProblemWith(request.Ado, SyncHandlerKinds.Ado) ?? ProblemWith(request.Pr, SyncHandlerKinds.PullRequests);

        if (problem is not null)
            return Outcome<SyncHandlersSetting>.Failure(problem);

        await SaveIfGivenAsync(vault, SyncHandlerKinds.Ado, request.Ado, cancellation);
        await SaveIfGivenAsync(vault, SyncHandlerKinds.PullRequests, request.Pr, cancellation);

        return Outcome<SyncHandlersSetting>.Success(await ReadAsync(vault, cancellation));
    }

    private static Problem? ProblemWith(string? handler, string sync)
    {
        return handler is null || SyncHandlerKinds.IsHandler(handler) ? null : Problem.Invalid($"The {sync} sync is handled by \"{SyncHandlerKinds.Management}\" or \"{SyncHandlerKinds.Flow}\", not \"{handler}\".");
    }

    private async Task SaveIfGivenAsync(string vault, string sync, string? handler, CancellationToken cancellation)
    {
        if (handler is not null)
            await VaultSyncHandlers.SaveAsync(db, vault, sync, handler, cancellation);
    }
}
