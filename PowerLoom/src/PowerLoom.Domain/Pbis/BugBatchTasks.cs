using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Pbis;

// Legacy: the refinement tasks syncs made on a parent PBI for a group of its bugs (`data.bugs`) before 2026-11-11, which are left to
// close. Such a task is marked `blocking: false`, so the parent's own status ignores it (PipelineStatusDerivation), while the bugs it
// lists follow its status (PbiStatusSync.RecalculateBugsOfBatchesAsync): refined when it is done. Nothing makes them any more.
public static class BugBatchTasks
{
    public const string BugsProperty = "bugs";

    private const string Blocking = "blocking";

    public static List<int> BugIdsOf(string? data) => ItemData.StringsOf(data, BugsProperty).Select(int.Parse).ToList();

    public static bool IsBatchOf(LocalItem task, int bugId) => BugIdsOf(task.Data).Contains(bugId);

    // The task as the bug sees it: a blocker of its own (the parent ignores the marker, the bug does not).
    public static LocalItem AsTaskOf(LocalItem batch)
    {
        var node = JsonNode.Parse(batch.Data ?? "{}")!.AsObject();

        node.Remove(Blocking);

        return new LocalItem { Id = batch.Id, Kind = batch.Kind, Status = batch.Status, Assignee = batch.Assignee, Data = node.ToJsonString(), ParentId = batch.ParentId };
    }
}
