using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// The tech-writer's merge tasks that exist for a vault draft (the draft scan creates none, user decision 2026-11-11; a flow started by
// `vault.newDraft` makes one, and a hand-off can); a task whose draft is gone is done.
public static class DraftTasks
{
    // What local_item.data holds on a task for a draft, as the tech-writer reads it (packages/agents DraftTaskData).
    public const string DraftKey = "draft";

    private static readonly string[] DataKeys = [DraftKey, "path", "project", "target", "source", "captured"];

    private const string Actor = "drafts";
    private const string GoneResolution = "The draft is no longer in draft/ (merged or deleted outside the tech-writer).";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];

    // Not finished: a second task for the same draft would double the work (a blocked one waits for a person).
    private static readonly ItemStatus[] Unfinished = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked];

    // Only draft tasks: the tech-writer's actualize tasks (from the vault review) have no draft.
    public static async Task<List<LocalItem>> WaitingAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        return await db.LocalItems.FromSql($"select * from local_item where kind = 'docs' and vault = {vault} and data->>'draft' is not null")
            .Where(task => Waiting.Contains(task.Status)).ToListAsync(cancellation);
    }

    // The names among `names` that have an unfinished docs task of the vault (any of its tasks that names the draft in its data).
    public static async Task<HashSet<string>> NamesWithUnfinishedTaskAsync(PowerLoomDbContext db, string vault, IReadOnlyCollection<string> names, CancellationToken cancellation)
    {
        var wanted = names.ToArray();
        var data = await db.LocalItems.FromSql($"select * from local_item where kind = 'docs' and vault = {vault} and data->>'draft' = any({wanted})")
            .Where(task => Unfinished.Contains(task.Status)).Select(task => task.Data).ToListAsync(cancellation);

        return data.Select(json => ItemData.StringOf(json, DraftKey)!).ToHashSet();
    }

    public static Dictionary<string, object?> DataOf(string name, string path, string project, string target, string source, string captured)
    {
        return new Dictionary<string, object?> { [DraftKey] = name, ["path"] = path, ["project"] = project, ["target"] = target, ["source"] = source, ["captured"] = captured };
    }

    // The draft fields of a task's data, for a copy of the task (a start over): none for a task that is no draft's.
    public static Dictionary<string, object?>? DataCarriedOver(string? data)
    {
        if (ItemData.StringOf(data, DraftKey) is null)
            return null;

        return DataKeys.ToDictionary(key => key, key => (object?)(ItemData.StringOf(data, key) ?? ""));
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
