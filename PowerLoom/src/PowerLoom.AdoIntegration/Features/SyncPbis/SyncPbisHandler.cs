using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Features.SyncRepositories;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;
using PowerLoom.Persistence.Settings;
using Wolverine;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// Recorded as a sync run (the Runs page); a failure keeps the run with its error and lets Wolverine retry or dead-letter.
public static class SyncPbisHandler
{
    public static async Task Handle(SyncPbis message, AdoSettingsStore settings, IAdoClientFactory clients, PowerLoomDbContext db, SprintSync sprintSync, ImportSync importSync, SinglePbiSync singleSync, DiscussionSync discussions, BugBatchStarter bugBatches, NewPbiTriggers newPbis, IMessageBus bus, ILogger<SyncPbis> logger, CancellationToken cancellation)
    {
        var runId = await JobRuns.StartAsync(db, JobStages.Sync, cancellation);

        try
        {
            var outcome = await RunAsync(message, settings, clients, sprintSync, importSync, singleSync, discussions, runId, cancellation);

            await JobRuns.FinishAsync(db, runId, outcome.Outcome, outcome.Outcome == RunOutcome.Success ? null : outcome.Message, cancellation);
            logger.LogInformation("sync {Vault} {Outcome}: {Message}", message.Vault, outcome.Outcome, outcome.Message);

            if (outcome.Outcome == RunOutcome.Success && message.AdoId is null && message.Sources == SyncSources.Sprint)
                await bus.PublishAsync(new SyncRepositories.SyncRepositories(message.Vault));

            if (outcome.Outcome == RunOutcome.Success)
                await HandOutNewItemsAsync(message.Vault, bugBatches, newPbis, cancellation);
        }
        catch (Exception error)
        {
            await JobRuns.FinishAsync(db, runId, RunOutcome.Failed, error.Message, cancellation);
            throw;
        }
    }

    // Bugs are prepared without the user (user decision 2026-10-09), one batch per parent PBI (user decision 2026-11-09): right
    // after the sync that brought them, the new or changed bugs of each parent get their notes and one refinement task on the
    // parent, or, when Flow handles the ADO sync, go out as `ado.newBug` events. Flow also gets the new PBIs (`ado.newPbi`).
    private static async Task HandOutNewItemsAsync(string vault, BugBatchStarter bugBatches, NewPbiTriggers newPbis, CancellationToken cancellation)
    {
        await bugBatches.StartAsync(null, cancellation);
        await newPbis.RunAsync(vault, cancellation);
    }

    private static async Task<SyncOutcome> RunAsync(SyncPbis message, AdoSettingsStore settings, IAdoClientFactory clients, SprintSync sprintSync, ImportSync importSync, SinglePbiSync singleSync, DiscussionSync discussions, long runId, CancellationToken cancellation)
    {
        // A PBI PowerLoom has stays in its vault; a new one joins the vault the user had selected.
        var vault = message.AdoId is { } adoId ? await singleSync.VaultOfAsync(adoId, cancellation) ?? message.Vault : message.Vault;
        var ado = await settings.ReadAdoAsync(vault, cancellation);

        if (ado is null || !ado.IsConfigured)
            return new SyncOutcome(RunOutcome.NoOp, $"ADO settings are not configured for {vault}");

        var client = clients.For(new AdoConnection(ado.OrgUrl, ado.Project, ado.Team, ado.Pat));
        var outcome = await SyncItemsAsync(message, vault, ado, settings, client, sprintSync, importSync, singleSync, runId, cancellation);

        if (outcome.Outcome != RunOutcome.Success)
            return outcome;

        var maxItems = (await settings.ReadSyncAsync(vault, cancellation)).MaxItemsPerRun;
        var discussionsRead = await discussions.RunAsync(vault, client, maxItems, cancellation);

        return outcome with { Message = $"{outcome.Message}; {discussionsRead} discussion(s) read" };
    }

    private static async Task<SyncOutcome> SyncItemsAsync(SyncPbis message, string vault, AdoSettings ado, AdoSettingsStore settings, IAdoClient client, SprintSync sprintSync, ImportSync importSync, SinglePbiSync singleSync, long runId, CancellationToken cancellation)
    {
        if (message.AdoId is { } single)
            return await singleSync.RunAsync(vault, single, client, runId, cancellation);

        if (message.Sources == SyncSources.Imports)
            return await importSync.RunAsync(vault, ado, client, runId, cancellation);

        return await sprintSync.RunAsync(vault, ado, await settings.ReadSyncAsync(vault, cancellation), client, runId, cancellation);
    }
}
