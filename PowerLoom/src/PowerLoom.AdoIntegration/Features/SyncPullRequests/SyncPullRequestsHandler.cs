using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Infrastructure.Messaging;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Runs;
using Wolverine;
using Wolverine.Runtime.Handlers;
using PowerLoom.AdoIntegration.Features.SyncPbis;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// Recorded as a pull-requests run (the Runs page); a failure keeps the run with its error, is logged as an error (the log tool
// and the error log show it, with the run's id) and ends there: the next tick runs it again, and rethrowing would log it a second time.
// The ADO calls retry short outages themselves (AdoRetryPolicy). A tick sent before the vault's last run began is dropped (AdoRunLog).
public static class SyncPullRequestsHandler
{
    private const string RunLogJob = "pull-requests";

    public static void Configure(HandlerChain chain)
    {
        chain.DropFailedRuns();
    }

    public static async Task Handle(SyncPullRequests message, AdoSettingsStore settings, IAdoClientFactory clients, PowerLoomDbContext db, Envelope envelope, AdoRunLog runLog, PullRequestSync sync, ILogger<SyncPullRequests> logger, CancellationToken cancellation)
    {
        if (!runLog.TryBegin(RunLogJob, message.Vault, envelope.SentAt))
        {
            logger.LogInformation("pull-requests {Vault}: a run began after this was asked for, so it is not run again", message.Vault);

            return;
        }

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
