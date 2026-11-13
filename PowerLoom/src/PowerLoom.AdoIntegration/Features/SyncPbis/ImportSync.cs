using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Contracts;
using PowerLoom.Contracts.Imports;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// The link job of the mail sync (plan AD): an item from the mail sync names PBIs by the ADO work item links in it; each is synced and the new
// ones raised as `ado.newPbi` when the item says so (no task is queued: user decision 2026-11-11). Reached through IMailLinkJob (MailLinkJob).
public sealed class ImportSync(PowerLoomDbContext db, SinglePbiSync singleSync, SyncBookkeeping bookkeeping, NewPbiTriggers newPbis)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // Statuses a PBI has before it's prepared (or after ADO content changed); any other status means it's in the
    // pipeline, and an import must not raise it again (assumption, 2026-10-02).
    private static readonly PipelineStatus[] Preparable = [PipelineStatus.New, PipelineStatus.Stale];

    // Same source + sourceRef imported before without failures → nothing done (re-sent items are harmless). A summary of what was done, or a problem (status 502) naming the PBIs that failed, which a retry can fix.
    public async Task<Outcome<string>> ImportAsync(string vault, AdoSettings ado, IAdoClient client, long runId, PbiImportRequest request, CancellationToken cancellation)
    {
        var previous = await db.PbiImports.SingleOrDefaultAsync(row => row.Source == request.Source && row.SourceRef == request.SourceRef, cancellation);

        if (previous is not null && !HasFailed(previous.Results))
            return Outcome<string>.Success("imported before");

        var ids = (request.AdoIds ?? []).Concat(PbiLinks.Extract(ado, request.Html, request.Text)).Distinct().ToList();
        var synced = await SyncAllAsync(vault, client, runId, ids, cancellation);
        var results = request.Prepare == false ? synced : await RaiseNewAsync(vault, synced, cancellation);

        await SaveImportAsync(previous, vault, request, results, cancellation);

        return results.Any(result => result.Outcome == PbiImportResult.Failed) ? Outcome<string>.Failure(new Problem(502, Summary(results))) : Outcome<string>.Success(Summary(results));
    }

    // PBIs deleted in PowerLoom stay deleted (assumption, 2026-10-02): only Sync PBI on the Backlog brings one back. One PBI
    // failing (not in ADO, no access) doesn't stop the others; one already started in ADO is refused.
    private async Task<List<PbiImportResult>> SyncAllAsync(string vault, IAdoClient client, long runId, List<int> ids, CancellationToken cancellation)
    {
        var deleted = await bookkeeping.DeletedPbiIdsAsync(cancellation);
        var results = new List<PbiImportResult>();

        foreach (var adoId in ids)
            results.Add(deleted.Contains(adoId) ? new PbiImportResult(adoId, PbiImportResult.Deleted) : await SyncOneAsync(vault, client, runId, adoId, cancellation));

        return results;
    }

    private async Task<PbiImportResult> SyncOneAsync(string vault, IAdoClient client, long runId, int adoId, CancellationToken cancellation)
    {
        try
        {
            var synced = await singleSync.FetchAndStoreAsync(vault, adoId, client, runId, onlyNotStarted: true, cancellation);

            return synced.Ok ? new PbiImportResult(adoId, PbiImportResult.Synced) : new PbiImportResult(adoId, PbiImportResult.Refused, synced.Problem!.Detail);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            return new PbiImportResult(adoId, PbiImportResult.Failed, error.Message);
        }
    }

    // The new PBIs are raised as `ado.newPbi` for the flows that listen (user decision 2026-11-09, 2026-11-11); the others are left
    // alone, in the pipeline already.
    private async Task<List<PbiImportResult>> RaiseNewAsync(string vault, List<PbiImportResult> results, CancellationToken cancellation)
    {
        var syncedIds = results.Where(result => result.Outcome == PbiImportResult.Synced).Select(result => result.AdoId).ToList();
        var preparable = (await db.WorkItems.AsNoTracking().Where(row => syncedIds.Contains(row.AdoId) && Preparable.Contains(row.PipelineStatus)).Select(row => row.AdoId).ToListAsync(cancellation)).ToHashSet();

        var raised = (await newPbis.RaiseAsync(vault, preparable, cancellation)).ToHashSet();

        return results.Select(result => result.Outcome != PbiImportResult.Synced ? result : result with { Outcome = OutcomeOf(result.AdoId, preparable, raised) }).ToList();
    }

    // Raised only when the event was published now; a PBI that could be raised but whose event was recorded before stays "synced".
    private static string OutcomeOf(int adoId, HashSet<int> preparable, HashSet<int> raised)
    {
        if (!preparable.Contains(adoId))
            return PbiImportResult.InPipeline;

        return raised.Contains(adoId) ? PbiImportResult.Raised : PbiImportResult.Synced;
    }

    // A re-sent item with a failed PBI is imported again; its row is updated with the new results.
    private async Task SaveImportAsync(PbiImport? previous, string vault, PbiImportRequest request, List<PbiImportResult> results, CancellationToken cancellation)
    {
        var row = previous ?? db.PbiImports.Add(new PbiImport { Source = request.Source, SourceRef = request.SourceRef }).Entity;

        row.Vault = vault;
        row.Title = request.Title;
        row.Sender = request.From;
        row.OccurredAt = request.OccurredAt is null ? null : DateTimeOffset.Parse(request.OccurredAt, null, System.Globalization.DateTimeStyles.AssumeUniversal).UtcDateTime;
        row.Results = JsonSerializer.Serialize(results, Json);
        row.UpdatedAt = DateTime.UtcNow;

        await db.SaveChangesAsync(cancellation);
    }

    private static bool HasFailed(string results) => JsonSerializer.Deserialize<List<PbiImportResult>>(results, Json)?.Any(result => result.Outcome == PbiImportResult.Failed) == true;

    // "4 PBI(s): 2 raised, 1 in-pipeline, 1 failed", or "no PBI links".
    private static string Summary(List<PbiImportResult> results)
    {
        if (results.Count == 0)
            return "no PBI links";

        var parts = results.GroupBy(result => result.Outcome).Select(group => $"{group.Count()} {group.Key}");

        return $"{results.Count} PBI(s): {string.Join(", ", parts)}";
    }
}
