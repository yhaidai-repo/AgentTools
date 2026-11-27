using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Vaults.WorkHours.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Vaults.WorkHours;

// Configuration → Sync → Work hours, per vault.
public static class WorkHoursEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/work-hours")]
    public static Task<WorkHoursSettings> Read(string vault, WorkHoursSettingsStore store, CancellationToken cancellation) => store.ReadAsync(vault, cancellation);

    [WolverinePut("/api/vaults/{vault}/work-hours")]
    public static async Task<Results<Ok<WorkHoursSettings>, ProblemHttpResult>> Save(string vault, WorkHoursSettings settings, WorkHoursSettingsStore store, CancellationToken cancellation)
    {
        var saved = await store.SaveAsync(vault, settings, cancellation);

        return saved.Ok ? TypedResults.Ok(saved.Value) : saved.Problem.ToProblemResult();
    }
}
