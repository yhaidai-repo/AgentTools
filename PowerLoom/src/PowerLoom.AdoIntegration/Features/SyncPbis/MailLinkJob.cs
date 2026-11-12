using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Contracts.Imports;
using PowerLoom.Features.Pbis.BugBatches;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// The link job for a mail (plan AD, IMailLinkJob): the vault's ADO settings and client, a sync run on the Runs page, ImportSync's work, and
// what the sync handler used to run after an import (HandOutAsync, which the mail sync calls once per run, not per mail): the discussions
// of the synced PBIs, the bug batches, and New PBI for the PBIs the imports brought in. The run ends as Failed whatever stops it. A vault without ADO settings has no PBIs to sync: that is an expected
// refusal (400), not a failure to retry.
public sealed class MailLinkJob(AdoSettingsStore settings, IAdoClientFactory clients, ImportSync importSync, DiscussionSync discussions, BugBatchStarter bugBatches, NewPbiTriggers newPbis, PowerLoomDbContext db) : IMailLinkJob
{
    public async Task<Outcome<string>> ImportAsync(string vault, PbiImportRequest request, CancellationToken cancellation)
    {
        var ado = await settings.ReadAdoAsync(vault, cancellation);

        if (ado is null || !ado.IsConfigured)
            return Outcome<string>.Failure(Problem.Invalid($"ADO settings are not configured for {vault}"));

        var runId = await JobRuns.StartAsync(db, JobStages.Sync, cancellation);
        var outcome = RunOutcome.Failed;
        string? error = "The link job stopped before it finished.";

        try
        {
            var client = clients.For(new AdoConnection(ado.OrgUrl, ado.Project, ado.Team, ado.Pat));
            var imported = await importSync.ImportAsync(vault, ado, client, runId, request, cancellation);

            outcome = imported.Ok ? RunOutcome.Success : RunOutcome.Failed;
            error = imported.Ok ? null : imported.Problem.Detail;

            return imported;
        }
        catch (Exception failure) when (failure is not OperationCanceledException)
        {
            error = failure.Message;

            throw;
        }
        finally
        {
            await JobRuns.FinishAsync(db, runId, outcome, error, CancellationToken.None);
        }
    }

    public async Task HandOutAsync(string vault, CancellationToken cancellation)
    {
        var ado = await settings.ReadAdoAsync(vault, cancellation);

        if (ado is null || !ado.IsConfigured)
            return;

        var client = clients.For(new AdoConnection(ado.OrgUrl, ado.Project, ado.Team, ado.Pat));
        var maxItems = (await settings.ReadSyncAsync(vault, cancellation)).MaxItemsPerRun;

        await discussions.RunAsync(vault, client, maxItems, cancellation);
        await bugBatches.StartAsync(null, cancellation);
        await newPbis.RunAsync(vault, cancellation);
    }
}
