using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// The tech-writer's merge tasks that exist for a vault draft (none are made any more: the draft scan creates no agent task, user
// decision 2026-11-11); a task whose draft is gone is done.
public static class DraftTasks
{
    private const string Actor = "drafts";
    private const string GoneResolution = "The draft is no longer in draft/ (merged or deleted outside the tech-writer).";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];

    // Only draft tasks: the tech-writer's actualize tasks (from the vault review) have no draft.
    public static async Task<List<LocalItem>> WaitingAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        return await db.LocalItems.FromSql($"select * from local_item where kind = 'docs' and vault = {vault} and data->>'draft' is not null")
            .Where(task => Waiting.Contains(task.Status)).ToListAsync(cancellation);
    }

    public static string DraftNameOf(LocalItem task)
    {
        using var document = JsonDocument.Parse(task.Data ?? "{}");

        return document.RootElement.TryGetProperty("draft", out var name) && name.ValueKind == JsonValueKind.String ? name.GetString()! : task.Body ?? "";
    }

    // Merged or deleted outside the tech-writer (also by hand): nothing left to do. A running task is the runner's to end.
    public static async Task<int> CloseGoneAsync(PowerLoomDbContext db, IEnumerable<LocalItem> waiting, IReadOnlyDictionary<string, bool> stillDrafts, CancellationToken cancellation)
    {
        var gone = waiting.Where(task => stillDrafts.TryGetValue(DraftNameOf(task), out var isDraft) && !isDraft).ToList();

        foreach (var task in gone)
        {
            task.Resolution = GoneResolution;
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Done, Actor, null, cancellation);
        }

        return gone.Count;
    }
}
