using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Features.Flows.WorkerHandOffs.Models;
using PowerLoom.Persistence.Entities;
using System.Text.Json;

namespace PowerLoom.Features.Flows.WorkerHandOffs;

// Reads a hand-off question: whether an item is one, what it carries, and whether a person or the Coordinator approved it. Only the stored
// form answer decides: neither the item's title nor the text of an answer counts.
public static class WorkerHandOffMarks
{
    public const string ApproveOption = "Approve";
    public const string DecisionField = "decision";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static bool IsHandOff(LocalItem item) => ItemData.Has(item.Data, ItemData.WorkerHandOffKey);

    public static bool IsApproved(LocalItem item)
    {
        var choice = ItemAnswers.Read(item.Data)?.Values[DecisionField]?.GetValue<string>();

        return choice == ApproveOption;
    }

    public static WorkerHandOffMark? MarkOf(LocalItem item)
    {
        using var document = JsonDocument.Parse(item.Data ?? "{}");

        return document.RootElement.TryGetProperty(ItemData.WorkerHandOffKey, out var mark) ? mark.Deserialize<WorkerHandOffMark>(Json) : null;
    }
}
