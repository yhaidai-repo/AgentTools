using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Features.Agents.RunOutputs.Models;

namespace PowerLoom.Features.Agents.RunOutputs;

// The approval of a flow's worker counts only when a person answers the question: a run's outputs write that question open and
// unanswered, never closed or auto-answered, so no output can mint the approval.
public static class AnsweredWorkerApprovals
{
    private const string OpenStatus = "open";

    public static Problem? ProblemOf(IEnumerable<ItemSpec> items)
    {
        var forged = items.FirstOrDefault(IsAnswered);

        return forged is null ? null : Problem.Invalid($"The item \"{forged.Title}\" asks a person to approve a flow's worker: a run writes it open and unanswered.");
    }

    private static bool IsAnswered(ItemSpec item) => IsApproval(item.Data) && (item.Status != OpenStatus || item.AutoAnswer is not null || item.Data.TryGetProperty(AnswerForms.AnswerKey, out _));

    private static bool IsApproval(JsonElement data) => data.ValueKind == JsonValueKind.Object && data.TryGetProperty(ItemData.WorkerApprovalKey, out _);
}
