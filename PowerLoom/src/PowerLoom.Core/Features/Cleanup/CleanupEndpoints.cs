using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Contracts;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Infrastructure.Http;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;
using Wolverine;
using Wolverine.Http;

namespace PowerLoom.Features.Cleanup;

// Settings → Sync → Cleanup: the buffers, the dry-run switch, Run now for a report before deletion is switched on, and Preview for the list of what would go.
public static class CleanupEndpoints
{
    public static Task<ProblemDetails> ValidateAsync(string vault, PowerLoomDbContext db, CancellationToken cancellation) => VaultChecks.NotAVaultAsync(vault, db, cancellation);

    [WolverineGet("/api/vaults/{vault}/cleanup")]
    public static async Task<CleanupStatus> Get(string vault, CleanupSettingsStore store, CancellationToken cancellation)
    {
        var settings = await store.ReadAsync(vault, cancellation);

        return new CleanupStatus(vault, settings.DryRun, await store.ReadReportAsync(vault, cancellation));
    }

    // Measured on every call (folder sizes, database rows, the browser and sandbox services' lists), for the storage chart.
    [WolverineGet("/api/vaults/{vault}/cleanup/usage")]
    public static Task<StorageUsage> GetUsage(string vault, StorageMeter meter, CancellationToken cancellation) => meter.MeasureAsync(vault, cancellation);

    [WolverinePut("/api/vaults/{vault}/cleanup")]
    public static async Task<Results<Ok<CleanupSettings>, ProblemHttpResult>> Put(string vault, SaveCleanupSettingsRequest request, CleanupSettingsStore store, CancellationToken cancellation)
    {
        var problem = ProblemOf(request);

        if (problem is not null)
            return problem.ToProblemResult();

        var settings = ToSettings(request);

        await store.SaveAsync(vault, settings, cancellation);

        return TypedResults.Ok(settings);
    }

    // The job runs in the background; the Status page shows the report when it is done.
    [WolverinePost("/api/vaults/{vault}/cleanup/run")]
    public static async Task<Accepted> Run(string vault, IMessageBus bus)
    {
        await bus.PublishAsync(new CleanUpArtefacts(vault, CleanupTrigger.Manual));

        return TypedResults.Accepted($"/api/vaults/{vault}/cleanup");
    }

    // A dry run whatever the settings say, answered at once: it deletes nothing, and writes neither the log nor the
    // last report. Settings → Cleanup shows what a real run would take.
    [WolverinePost("/api/vaults/{vault}/cleanup/preview")]
    public static async Task<CleanupReport> Preview(string vault, [FromServices] CleanupJob job, CancellationToken cancellation) => (await job.RunAsync(vault, preview: true, cancellation)).Report;

    private static Problem? ProblemOf(SaveCleanupSettingsRequest request)
    {
        var days = new[] { request.ClosedPbiDays, request.TrashDays, request.FailedImportDays, request.RunEventDays, request.BrowserArtefactDays, request.FailedRunBrowserArtefactDays, request.SqlSnapshotDays, request.SqlAutoBackupDays, request.FailedRunEventDays, request.ReceivedReportDays };

        if (days.Any(value => value < 0))
            return Problem.Invalid("Retention days are whole numbers; 0 switches a store's cleanup off.");

        if (request.StorageLimitMb < 0)
            return Problem.Invalid("The storage limit is a whole number of MB; 0 means no limit.");

        if (request.FailedRunBrowserArtefactDays < request.BrowserArtefactDays)
            return Problem.Invalid("A failed run's recordings are kept at least as long as the others.");

        return request.FailedRunEventDays > 0 && request.FailedRunEventDays < request.RunEventDays ? Problem.Invalid("A failed run's events are kept at least as long as the others.") : null;
    }

    private static CleanupSettings ToSettings(SaveCleanupSettingsRequest request) => new()
    {
        DryRun = request.DryRun,
        ClosedPbiDays = request.ClosedPbiDays,
        TrashDays = request.TrashDays,
        FailedImportDays = request.FailedImportDays,
        RunEventDays = request.RunEventDays,
        FailedRunEventDays = request.FailedRunEventDays,
        BrowserArtefactDays = request.BrowserArtefactDays,
        FailedRunBrowserArtefactDays = request.FailedRunBrowserArtefactDays,
        SqlSnapshotDays = request.SqlSnapshotDays,
        SqlAutoBackupDays = request.SqlAutoBackupDays,
        ReceivedReportDays = request.ReceivedReportDays,
        StorageLimitMb = request.StorageLimitMb,
    };
}
