using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks;

// How the question a task's second partial result in a row becomes (the runner's partialResult) ends the task that waits for it:
// Accept ends it done with that result, Cancel cancels it, and Continue only ends its wait, so it runs again. Closed without a
// choice (dismissed, deleted), the question leaves the task blocked with the result's reason.
public static class PartialResultAnswers
{
    private const string Field = "answer";
    private const string Continue = "Continue to finish it";
    private const string LegacyContinue = "Re-run to finish it";
    private const string Accept = "Accept it as it is";
    private const string Cancel = "Cancel the task";

    // For a question that was open until now: an older one the task was re-run past says nothing about it any more.
    public static async Task ApplyAsync(PowerLoomDbContext db, LocalItem question, string actor, CancellationToken cancellation)
    {
        if (!ItemData.Has(question.Data, ItemData.PartialResultKey))
            return;

        var choice = ChoiceOf(question);

        if (choice is Continue or LegacyContinue)
            return;

        var task = await WaitingTaskAsync(db, question, cancellation);

        if (task is not null)
            await EndAsync(db, task, question, choice, actor, cancellation);
    }

    private static string? ChoiceOf(LocalItem question) => ItemAnswers.Read(question.Data)?.Values[Field]?.GetValue<string>();

    // Only the task that still waits for this question: one that stopped waiting for it, was cancelled or finished is left alone.
    private static async Task<LocalItem?> WaitingTaskAsync(PowerLoomDbContext db, LocalItem question, CancellationToken cancellation)
    {
        var task = question.ParentId is null ? null : await TaskLocks.LockAsync(db, question.ParentId, cancellation);
        var isWaiting = task is { Status: ItemStatus.Open or ItemStatus.Blocked } && ItemData.StringsOf(task.Data, "dependsOn").Contains(question.Id);

        return isWaiting ? task : null;
    }

    private static Task EndAsync(PowerLoomDbContext db, LocalItem task, LocalItem question, string? choice, string actor, CancellationToken cancellation)
    {
        task.HeldBy = "[]";

        return choice switch
        {
            Accept => TaskEnding.FinishAsync(db, task, actor, null, cancellation),
            Cancel => CancelAsync(db, task, question, actor, cancellation),
            _ => TaskEnding.BlockAsync(db, task, BlockReasonOf(question), actor, null, cancellation),
        };
    }

    private static string BlockReasonOf(LocalItem question)
    {
        var mark = JsonNode.Parse(question.Data!)![ItemData.PartialResultKey]!;

        return mark["blockReason"]!.GetValue<string>();
    }

    private static Task<ItemStatus> CancelAsync(PowerLoomDbContext db, LocalItem task, LocalItem question, string actor, CancellationToken cancellation)
    {
        var request = new CloseItemRequest(task.Id, task.PbiId, CloseDecision.Cancel, $"Cancelled by the answer to {question.Id}", false);

        return ItemClosing.CloseAsync(db, task, request, cancellation, actor);
    }
}
