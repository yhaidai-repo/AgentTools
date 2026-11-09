using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.SyncHandlers.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.SyncHandlers;

// Which app handles the vault's ADO sync and pull request sync: Management (agent tasks) or Flow (events for the flows
// that listen to them).
public static class SyncHandlersEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/sync-handlers")]
    public static Task<SyncHandlersSetting> Read(string vault, SyncHandlersStore store, CancellationToken cancellation) => store.ReadAsync(vault, cancellation);

    [WolverinePut("/api/vaults/{vault}/sync-handlers")]
    public static async Task<Results<Ok<SyncHandlersSetting>, ProblemHttpResult>> Save(string vault, SaveSyncHandlersRequest request, SyncHandlersStore store, CancellationToken cancellation)
    {
        var saved = await store.SaveAsync(vault, request, cancellation);

        return saved.Ok ? TypedResults.Ok(saved.Value) : saved.Problem.ToProblemResult();
    }
}
