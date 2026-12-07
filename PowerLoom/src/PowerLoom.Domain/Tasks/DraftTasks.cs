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

    // The draft's identity across renames (ItemKeys.VaultDraftKey); empty on a task made before it was recorded.
    public const string IdentityKey = "draftKey";

    // On the last task of a leftover draft that gets no (further) retry: the ids of its tasks, which the vault review lists (packages/core draftCandidates).
    public const string StuckKey = "draftStuck";

    // Beside it when the draft was left before retries began, so none was made.
    public const string NotRetriedKey = "draftNotRetried";

    private static readonly string[] DataKeys = [DraftKey, "path", "project", "target", "source", "captured", IdentityKey];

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

    public static Dictionary<string, object?> DataOf(string name, string path, string project, string target, string source, string captured, string key = "")
    {
        return new Dictionary<string, object?> { [DraftKey] = name, ["path"] = path, ["project"] = project, ["target"] = target, ["source"] = source, ["captured"] = captured, [IdentityKey] = key };
    }

    // Every docs task of the vault that may be one of these drafts' (by identity or by name), oldest first; IsTaskOf says whose it is.
    public static Task<List<LocalItem>> OfDraftsAsync(PowerLoomDbContext db, string vault, IReadOnlyCollection<string> keys, IReadOnlyCollection<string> names, CancellationToken cancellation)
    {
        var wantedKeys = keys.ToArray();
        var wantedNames = names.ToArray();

        return db.LocalItems.FromSql($"select * from local_item where kind = 'docs' and vault = {vault} and (data->>'draftKey' = any({wantedKeys}) or data->>'draft' = any({wantedNames}))")
            .OrderBy(task => task.CreatedAt).ThenBy(task => task.Id).ToListAsync(cancellation);
    }

    // A task without an identity is matched by name and `captured` date, so one of an earlier draft of the same name is not counted.
    public static bool IsTaskOf(LocalItem task, string key, string name, string captured)
    {
        var identity = ItemData.StringOf(task.Data, IdentityKey);

        if (!string.IsNullOrEmpty(identity))
            return identity == key;

        return ItemData.StringOf(task.Data, DraftKey) == name && ItemData.StringOf(task.Data, "captured") == captured;
    }

    // Still being worked on or waiting for a person; a task that gave up after its failed attempts has ended.
    public static bool IsUnfinished(LocalItem task) => Unfinished.Contains(task.Status) && !TaskEnding.HasGivenUp(task);

    // A waiting task of a renamed draft follows it, so it is not taken for a task whose draft is gone.
    public static async Task FollowRenamedAsync(PowerLoomDbContext db, IEnumerable<LocalItem> waiting, IReadOnlyDictionary<string, (string Name, string Path)> draftsByKey, CancellationToken cancellation)
    {
        foreach (var task in waiting)
            Follow(task, draftsByKey);

        await db.SaveChangesAsync(cancellation);
    }

    private static void Follow(LocalItem task, IReadOnlyDictionary<string, (string Name, string Path)> draftsByKey)
    {
        var identity = ItemData.StringOf(task.Data, IdentityKey);

        if (string.IsNullOrEmpty(identity) || !draftsByKey.TryGetValue(identity, out var draft) || DraftNameOf(task) == draft.Name)
            return;

        task.Data = ItemDataEdits.With(ItemDataEdits.With(task.Data, DraftKey, draft.Name), "path", draft.Path);
        task.Body = draft.Name;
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
