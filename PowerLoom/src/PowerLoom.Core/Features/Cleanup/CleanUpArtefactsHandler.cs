using System.Diagnostics;

namespace PowerLoom.Features.Cleanup;

// Runs the vault's cleanup (CleanupJob). The actions become data_access rows and the report the Status page shows.
public static class CleanUpArtefactsHandler
{
    public static async Task Handle(CleanUpArtefacts message, CleanupJob job, CleanupSettingsStore store, CleanupLog log, ILogger<CleanUpArtefacts> logger, CancellationToken cancellation)
    {
        var watch = Stopwatch.StartNew();
        var run = await job.RunAsync(message.Vault, preview: false, cancellation);
        var report = run.Report with { Trigger = message.Trigger };

        await log.WriteAsync(message.Vault, report.RanAt, run.Actions, (int)watch.ElapsedMilliseconds, cancellation);
        await store.SaveReportAsync(message.Vault, report, cancellation);
        logger.LogInformation("cleanup {Vault}: {Mode}, {Items} item(s), {Bytes} bytes, {Errors} error(s)", message.Vault, report.DryRun ? "dry run" : "deleted", report.Items, report.Bytes, report.Errors.Count);
    }
}
