using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.RemoveDependency.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Tasks.RemoveDependency;

// A person takes one item off everything a task waits for it through: an item a hand-off named that the task never needed, or
// one nobody will close, would hold it forever. It leaves `data.dependsOn` and the access anchors and joins `data.waivedItems`,
// since the PBI-wide checks (open items for the person, other agents' open tasks) would hold the task for it again at the next
// dispatch. A hand-off gate (HandoffGates) and a flow predecessor the task depends on stay, since removing them would start the
// task without the approval or the flow's order. The wait holds that list the item lose it (WaitHold), as does the deadlock hold that names it (every other hold stays),
// and a blocked task left with no hold is open again.
public static class TaskDependencyRemoval
{
    private const string DependsOn = "dependsOn";
    private const string Actor = "human";

    private const string NodeKey = "key";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly KebabCaseNameTranslator Labels = new();

    public static async Task<Outcome<LocalItem>> RemoveAsync(PowerLoomDbContext db, int? adoId, string itemId, string dependencyId, CancellationToken cancellation)
    {
        var task = await ItemScope.FindAsync(db, adoId, itemId, cancellation);
        var problem = task is null ? Problem.NotFound($"{itemId} isn't a task of {ItemScope.PbiLabel(adoId)}.") : StateProblem(task, dependencyId);

        problem ??= await ProtectedProblemAsync(db, task!, dependencyId, cancellation);

        if (problem is not null)
            return Outcome<LocalItem>.Failure(problem);

        await RemoveFromAsync(db, task!, dependencyId, cancellation);

        return Outcome<LocalItem>.Success(task!);
    }

    public static List<string> DependenciesOf(LocalItem task) => ItemData.StringsOf(task.Data, DependsOn);

    public static string StatusOf(LocalItem task) => Labels.TranslateMemberName(task.Status.ToString());

    public static List<string> HeldReasonsOf(LocalItem task) => JsonSerializer.Deserialize<List<string>>(task.HeldBy, Json) ?? [];

    private static Problem? StateProblem(LocalItem task, string dependencyId)
    {
        if (!Waiting.Contains(task.Status))
            return Problem.Conflict($"{task.Id} is {StatusOf(task)}: only an open or blocked task waits for anything.");

        return WaitsFor(task, dependencyId) ? null : Problem.Conflict($"{task.Id} doesn't wait for {dependencyId}. {HoldsSentenceOf(task)}");
    }

    private static bool WaitsFor(LocalItem task, string dependencyId) =>
        DependenciesOf(task).Contains(dependencyId) || AccessAnchors.AnchorsOf(task.Data).Contains(dependencyId) || HeldReasonsOf(task).Any(reason => Lists(reason, dependencyId));

    private static string HoldsSentenceOf(LocalItem task)
    {
        var holds = HeldReasonsOf(task);

        return holds.Count == 0 ? "Nothing holds it now." : $"It is held by: {string.Join("; ", holds)}";
    }

    private static async Task<Problem?> ProtectedProblemAsync(PowerLoomDbContext db, LocalItem task, string dependencyId, CancellationToken cancellation)
    {
        if (!DependenciesOf(task).Contains(dependencyId))
        {
            return null;
        }

        if (await IsHandoffGateAsync(db, dependencyId, cancellation))
            return Problem.Conflict($"{dependencyId} is a hand-off gate of {task.Id}: the task starts only as the gate allows, so it can't be removed. Answer or close {dependencyId} instead.");

        return await IsFlowPredecessorAsync(db, task, dependencyId, cancellation)
            ? Problem.Conflict($"{dependencyId} is a step {task.Id} follows in its flow: removing it would start the task out of the flow's order.")
            : null;
    }

    private static async Task<bool> IsHandoffGateAsync(PowerLoomDbContext db, string dependencyId, CancellationToken cancellation)
    {
        var gates = await db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from handoff where to_item_id = {dependencyId} and gate <> 'none'").SingleAsync(cancellation);

        return gates > 0;
    }

    // A flow's own step task carries the node key; the questions and human tasks a step's run made carry the execution only.
    private static async Task<bool> IsFlowPredecessorAsync(PowerLoomDbContext db, LocalItem task, string dependencyId, CancellationToken cancellation)
    {
        var executionId = task.FlowExecutionId;
        var dependency = await db.LocalItems.AsNoTracking().Where(item => item.Id == dependencyId).Select(item => new { item.FlowExecutionId, item.Data }).SingleOrDefaultAsync(cancellation);

        return executionId is not null && dependency?.FlowExecutionId == executionId && ItemData.StringOf(dependency.Data, NodeKey) is not null;
    }

    private static async Task RemoveFromAsync(PowerLoomDbContext db, LocalItem task, string dependencyId, CancellationToken cancellation)
    {
        var holds = HeldReasonsOf(task).Select(reason => WithoutItem(reason, dependencyId)).OfType<string>().ToList();

        task.Data = WithoutWaitFor(task.Data, dependencyId);
        task.HeldBy = JsonSerializer.Serialize(holds);

        if (task.Status == ItemStatus.Blocked && holds.Count == 0)
        {
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, Actor, null, cancellation);

            return;
        }

        await db.SaveChangesAsync(cancellation);
    }

    // "Waiting for AT-1, Q-1" without Q-1 is "Waiting for AT-1"; a wait hold that listed only the item goes.
    private static string? WithoutItem(string reason, string dependencyId) => Lists(reason, dependencyId) ? WaitHold.Of(reason)?.Without(dependencyId) : reason;

    private static bool Lists(string reason, string itemId) => WaitHold.Of(reason)?.Ids.Contains(itemId) == true || DependencyCycles.DeadlockDependencyOf(reason) == itemId;

    private static string WithoutWaitFor(string? data, string dependencyId)
    {
        var unlisted = ItemDataEdits.WithoutString(data, DependsOn, dependencyId);
        var unanchored = AccessAnchors.WithoutAnchor(unlisted, dependencyId);
        var waived = ItemData.StringsOf(data, ItemData.WaivedItemsKey).Append(dependencyId).Distinct().ToList();

        return ItemDataEdits.With(unanchored, ItemData.WaivedItemsKey, waived);
    }
}
