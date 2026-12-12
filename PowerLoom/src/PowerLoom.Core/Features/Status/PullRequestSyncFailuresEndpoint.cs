using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Status.Models;
using PowerLoom.Features.Status.Probes;
using PowerLoom.Persistence.Runs;
using Wolverine.Http;

namespace PowerLoom.Features.Status;

// The Reviews page's part of the status, without the rest of it.
public static class PullRequestSyncFailuresEndpoint
{
    [WolverineGet("/api/status/pull-request-sync-failures")]
    public static async Task<List<Attention>> Get([FromServices] SyncFailuresProbe probe, CancellationToken cancellation, string? vault = null)
    {
        var streaks = await probe.ReadAsync([JobStages.PullRequests], vault, cancellation);

        return SyncFailureRules.Warnings(streaks).ToList();
    }
}
