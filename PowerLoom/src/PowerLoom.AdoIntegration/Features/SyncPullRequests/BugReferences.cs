using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;

namespace PowerLoom.AdoIntegration.Features.SyncPullRequests;

// QA writes a pull request comment and a Bug for one finding, so it must trigger once (user decision 2026-11-09): a reviewer's
// comment that references a PowerLoom bug (`#12345` or a `_workitems/edit/12345` link) is the bug's, and goes the bug way (the ADO
// sync's `ado.newBug` event of the bug's parent), not a `pr.newComment`. A PowerLoom bug is a bug recorded in PowerLoom (QA's `[BUG]` Task
// or a bug reported in PowerLoom) under a PBI of the vault, whether PowerLoom has it yet or ADO does; a bug PowerLoom doesn't have yet
// is fetched with the single work-item sync, so it joins the next bug event. Any other work item referenced (a Task, a PBI, a bug of another parent) leaves the comment as it is, and is never
// stored here: a referenced item must not become a top-level PBI or an `ado.newPbi`.
public sealed partial class BugReferences(PowerLoomDbContext db, SinglePbiSync singleSync)
{
    private const int MaxReferences = 5;

    private static readonly string[] BugFields = ["System.WorkItemType", "System.Title", "System.Parent"];

    // `#12345` not after a word character or "PR", and not the start of a longer token (`#12ab34`, a colour); a work item link.
    public static IReadOnlyList<int> IdsIn(string text)
    {
        return Reference().Matches(text).Select(match => int.Parse(match.Groups["id"].Value)).Distinct().Take(MaxReferences).ToList();
    }

    // `runId` null: the bug is not fetched when PowerLoom doesn't have it (a status change needs a run).
    public async Task<bool> ReferencesBugAsync(string vault, string text, IAdoClient client, long? runId, CancellationToken cancellation)
    {
        var ids = IdsIn(text);

        if (ids.Count == 0)
            return false;

        var known = await db.Bugs.AsNoTracking().Where(bug => ids.Contains(bug.WorkItemId) && bug.WorkItem.Vault == vault).AnyAsync(cancellation);

        return known || (runId is not null && await AnyBugInAdoAsync(vault, ids, client, runId.Value, cancellation));
    }

    // The first referenced item that is a bug of the vault stops the search.
    private async Task<bool> AnyBugInAdoAsync(string vault, IReadOnlyList<int> ids, IAdoClient client, long runId, CancellationToken cancellation)
    {
        foreach (var id in ids)
        {
            if (await FetchedBugAsync(vault, id, client, runId, cancellation))
                return true;
        }

        return false;
    }

    private async Task<bool> FetchedBugAsync(string vault, int id, IAdoClient client, long runId, CancellationToken cancellation)
    {
        var parent = await BugParentInAdoAsync(id, client, cancellation);

        if (parent is null || !await db.WorkItems.AnyAsync(item => item.AdoId == parent && item.Vault == vault && item.ParentId == null, cancellation))
            return false;

        await singleSync.FetchAndStoreAsync(vault, id, client, runId, onlyNotStarted: false, cancellation);

        return true;
    }

    // The parent of the work item when it is a `[BUG]` Task; null for anything else, or when ADO doesn't answer.
    private static async Task<int?> BugParentInAdoAsync(int id, IAdoClient client, CancellationToken cancellation)
    {
        try
        {
            var item = (await client.GetWorkItemsAsync([id], BugFields, cancellation)).FirstOrDefault();

            if (item is null || !BugRule.IsMarkedBug(Text(item.Fields, BugFields[0]), Text(item.Fields, BugFields[1])))
                return null;

            return item.Fields.TryGetValue(BugFields[2], out var parent) && parent.ValueKind == JsonValueKind.Number ? parent.GetInt32() : null;
        }
        catch (AdoRequestException)
        {
            return null;
        }
    }

    private static string Text(Dictionary<string, JsonElement> fields, string key) => fields.TryGetValue(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

    [GeneratedRegex(@"(?:(?<![\w!])(?<!\bPR\s{0,3})(?<!\bpull request\s{0,3})#|_workitems/edit/)(?<id>\d+)(?![\w])", RegexOptions.IgnoreCase)]
    private static partial Regex Reference();
}
