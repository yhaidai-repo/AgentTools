using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Pbis;

// The new refinement task on a parent PBI that covers a group of its bugs, and only them (user decision 2026-11-09). It is marked
// `blocking: false`, so the parent's own status ignores it (PipelineStatusDerivation), while the bugs it lists follow its status
// (PbiStatusSync): refined when it is done, so they never wait without a task.
public static class BugBatchTasks
{
    public const string BugsProperty = "bugs";

    private const string Blocking = "blocking";

    public static string DataOf(IEnumerable<int> bugIds)
    {
        return new JsonObject { [Blocking] = false, [BugsProperty] = BugIdsNode(bugIds) }.ToJsonString();
    }

    public static List<int> BugIdsOf(string? data) => ItemData.StringsOf(data, BugsProperty).Select(int.Parse).ToList();

    public static bool IsBatchOf(LocalItem task, int bugId) => BugIdsOf(task.Data).Contains(bugId);

    // The task as the bug sees it: a blocker of its own (the parent ignores the marker, the bug does not).
    public static LocalItem AsTaskOf(LocalItem batch)
    {
        var node = JsonNode.Parse(batch.Data ?? "{}")!.AsObject();

        node.Remove(Blocking);

        return new LocalItem { Id = batch.Id, Kind = batch.Kind, Status = batch.Status, Assignee = batch.Assignee, Data = node.ToJsonString(), ParentId = batch.ParentId };
    }

    private static JsonArray BugIdsNode(IEnumerable<int> bugIds) => new(bugIds.Order().Select(id => (JsonNode)id.ToString()).ToArray());
}
