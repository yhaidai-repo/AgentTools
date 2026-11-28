using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.ImportSources.SourceSettings.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;
using Wolverine.Http;

namespace PowerLoom.Features.ImportSources.SourceSettings;

// Settings → Mail sync: the cron, the cap and the switch (feature `mailSync`). The ScheduleTicker reads the cron from here:
// saving is enough.
public static class SourceSettingsEndpoint
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverinePut("/api/vaults/{vault}/import-sources")]
    public static async Task<Results<Ok<SavedSourceSettings>, ProblemHttpResult>> Put(string vault, SourceSettingsRequest request, ImportSettingsStore store, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var problem = ProblemOf(request);

        if (problem is not null)
            return problem.ToProblemResult();

        await store.SaveAsync(vault, new ImportSettings { Cron = request.Cron.Trim(), MaxItemsPerRun = request.MaxItemsPerRun }, cancellation);
        await VaultFeatures.SetAsync(db, vault, VaultFeatures.MailSync, request.Enabled, cancellation);

        return TypedResults.Ok(new SavedSourceSettings(request.Enabled));
    }

    private static Problem? ProblemOf(SourceSettingsRequest request)
    {
        if (request.MaxItemsPerRun < 1)
            return Problem.Invalid("Max items per run must be a whole number above 0.");

        return CronDue.IsValid(request.Cron.Trim()) ? null : Problem.Invalid($"\"{request.Cron}\" isn't a cron expression (five fields, e.g. */5 * * * *).");
    }
}
