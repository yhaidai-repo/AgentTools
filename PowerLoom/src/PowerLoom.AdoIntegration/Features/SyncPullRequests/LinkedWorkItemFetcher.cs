using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.AdoIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using System.Text.Json;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// Which of the work items a pull request's comments name, and PowerLoom doesn't have, come in: a Task, Bug or PBI of the vault's ADO
// project, named explicitly or under the PR's PBI. What was looked up and refused is remembered per pull request, so it isn't fetched
// again at every check; one refused only for its place is looked up again when a comment names it explicitly.
public sealed class LinkedWorkItemFetcher(PowerLoomDbContext db)
{
    // Work items fetched from Azure DevOps per pull request and check; the rest are fetched by the next ones.
    private const int MaxFetchedPerCheck = 50;

    private static readonly string[] LinkableTypes = ["Task", .. Wiql.PbiTypeNames];

    // `wanted`: the ids to look up, each with whether it is named explicitly. `underPbi`: the PBI and what PowerLoom has under it.
    public async Task<List<MappedWorkItem>> FetchAsync(int prId, IReadOnlyDictionary<int, bool> wanted, IReadOnlySet<int> underPbi, AdoSettings ado, IAdoClient client, CancellationToken cancellation)
    {
        var ids = await NotRefusedAsync(prId, wanted, cancellation);
        var found = await ReadAsync(ids, client, cancellation);

        if (found is null)
        {
            return [];
        }

        var linkable = found.Where(item => IsLinkable(item, ado.Project)).Select(WorkItemMapper.Map).ToDictionary(item => item.AdoId);
        var accepted = linkable.Values.Where(item => wanted[item.AdoId] || IsUnder(item, linkable, underPbi)).ToList();

        await RememberRefusedAsync(prId, ids.Except(accepted.Select(item => item.AdoId)).ToList(), linkable.Keys.ToHashSet(), cancellation);

        // A parent that comes in with its child is stored first, so the child goes under it.
        return accepted.OrderBy(item => item.AdoParentId is { } parent && linkable.ContainsKey(parent)).ToList();
    }

    private async Task<List<int>> NotRefusedAsync(int prId, IReadOnlyDictionary<int, bool> wanted, CancellationToken cancellation)
    {
        var ids = wanted.Keys.ToList();
        var refused = await db.PrRefusedWorkItems.AsNoTracking()
            .Where(row => row.PrId == prId && ids.Contains(row.WorkItemId))
            .Select(row => new { row.WorkItemId, row.IsAnyMention })
            .ToListAsync(cancellation);
        var skipped = refused.Where(row => row.IsAnyMention || !wanted[row.WorkItemId]).Select(row => row.WorkItemId);

        return ids.Except(skipped).OrderDescending().Take(MaxFetchedPerCheck).ToList();
    }

    // Null when Azure DevOps can't answer now: nothing is refused, and the next check tries again. A refused token fails the check.
    private static async Task<IReadOnlyList<AdoWorkItem>?> ReadAsync(List<int> ids, IAdoClient client, CancellationToken cancellation)
    {
        if (ids.Count == 0)
        {
            return null;
        }

        try
        {
            return await client.GetWorkItemsAsync(ids, AdoFields.Every, cancellation);
        }
        catch (AdoRequestException error) when (error.IsNotFoundOrTransient)
        {
            return null;
        }
    }

    private static bool IsLinkable(AdoWorkItem item, string project)
    {
        return LinkableTypes.Contains(TextOf(item, AdoFields.Type)) && string.Equals(TextOf(item, AdoFields.TeamProject), project, StringComparison.OrdinalIgnoreCase);
    }

    private static string? TextOf(AdoWorkItem item, string field) => item.Fields.TryGetValue(field, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    // Follows ADO's parents through the items fetched with it until one PowerLoom has under the PBI.
    private static bool IsUnder(MappedWorkItem item, Dictionary<int, MappedWorkItem> fetched, IReadOnlySet<int> underPbi)
    {
        var parent = item.AdoParentId;
        var steps = 0;

        while (steps++ < fetched.Count && parent is { } id && !underPbi.Contains(id) && fetched.TryGetValue(id, out var next))
        {
            parent = next.AdoParentId;
        }

        return parent is { } reached && underPbi.Contains(reached);
    }

    // A linkable item was refused for its place only; the rest (missing, another type or project) however it is named.
    private async Task RememberRefusedAsync(int prId, List<int> ids, HashSet<int> linkable, CancellationToken cancellation)
    {
        await db.PrRefusedWorkItems.Where(row => row.PrId == prId && ids.Contains(row.WorkItemId)).ExecuteDeleteAsync(cancellation);

        db.PrRefusedWorkItems.AddRange(ids.Select(id => new PrRefusedWorkItem { PrId = prId, WorkItemId = id, IsAnyMention = !linkable.Contains(id) }));

        await db.SaveChangesAsync(cancellation);
    }
}
