using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Infrastructure.Messaging;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;
using Wolverine.Runtime.Handlers;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// Recorded as a pull-requests run (the Runs page); a failure keeps the run with its error, is logged as an error (the log tool
// and the error log show it, with the run's id) and ends there: the next tick runs it again, and rethrowing would log it a second time.
// The ADO calls retry short outages themselves (AdoRetryPolicy).
public static class SyncPullRequestsHandler
{
    public static void Configure(HandlerChain chain)
    {
        chain.DropFailedRuns();
    }

    public static async Task Handle(SyncPullRequests message, AdoSettingsStore settings, IAdoClientFactory clients, PowerLoomDbContext db, PullRequestSync sync, ILogger<SyncPullRequests> logger, CancellationToken cancellation)
    {
        var runId = await JobRuns.StartAsync(db, JobStages.PullRequests, cancellation, message.Vault);

        try
        {
            var ado = await settings.ReadAdoAsync(message.Vault, cancellation);

            if (ado is null || !ado.IsConfigured)
            {
                await JobRuns.FinishAsync(db, runId, RunOutcome.NoOp, $"ADO settings are not configured for {message.Vault}");

                return;
            }

            var client = clients.For(new AdoConnection(ado.OrgUrl, ado.Project, ado.Team, ado.Pat));
            var summary = await sync.RunAsync(message.Vault, ado, await settings.ReadPullRequestsAsync(message.Vault, cancellation), client, runId, cancellation);

            await JobRuns.FinishAsync(db, runId, RunOutcome.Success, null);
            logger.LogInformation("pull-requests {Vault}: {Summary}", message.Vault, summary);
        }
        catch (Exception error)
        {
            await JobRuns.FinishAsync(db, runId, RunOutcome.Failed, error.Message);
            logger.LogError(error, "pull-requests {Vault}: the pull request sync failed (RUN-{RunId})", message.Vault, runId);
        }
    }
}
