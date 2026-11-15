using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Tasks.RemoveDependency;

// A person takes one item off what a task waits for (`data.dependsOn`): an item a hand-off named that the task never needed,
// or one nobody will close, would hold it forever. Only what an agent added may go: a hand-off gate (HandoffGates) and a
// flow predecessor stay, since removing them would start the task without the approval or the flow's order. The holds that
// name the item lose it (a hold left with other items keeps them), and a blocked task left with no hold is open again; the
// dispatcher's next check then holds it for what it still waits for, or starts it.
public static class TaskDependencyRemoval
{
    private const string DependsOn = "dependsOn";
    private const string Actor = "human";

    private const string FlowExecutionId = "flowExecutionId";
    private const string NodeKey = "key";
    private static readonly Regex HoldItems = new(@"^(?<prefix>Waiting for(?: you:)? )(?<ids>.+)$");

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

    private static Problem? StateProblem(LocalItem task, string dependencyId)
    {
        if (!Waiting.Contains(task.Status))
            return Problem.Conflict($"{task.Id} is {StatusOf(task)}: only an open or blocked task waits for anything.");

        var waitsForIt = DependenciesOf(task).Contains(dependencyId) || HeldReasonsOf(task).Any(reason => Names(reason, dependencyId));

        return waitsForIt ? null : Problem.Conflict($"{task.Id} doesn't depend on {dependencyId}.");
    }

    private static async Task<Problem?> ProtectedProblemAsync(PowerLoomDbContext db, LocalItem task, string dependencyId, CancellationToken cancellation)
    {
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
        var executionId = ItemData.StringOf(task.Data, FlowExecutionId);
        var dependencyData = await db.LocalItems.AsNoTracking().Where(item => item.Id == dependencyId).Select(item => item.Data).SingleOrDefaultAsync(cancellation);

        return executionId is not null && ItemData.StringOf(dependencyData, FlowExecutionId) == executionId && ItemData.StringOf(dependencyData, NodeKey) is not null;
    }

    private static async Task RemoveFromAsync(PowerLoomDbContext db, LocalItem task, string dependencyId, CancellationToken cancellation)
    {
        var holds = HeldReasonsOf(task).Select(reason => WithoutItem(reason, dependencyId)).OfType<string>().ToList();

        task.Data = WithoutDependency(task.Data, dependencyId);
        task.HeldBy = JsonSerializer.Serialize(holds);

        if (task.Status == ItemStatus.Blocked && holds.Count == 0)
        {
            await ItemStatusChange.SetAsync(db, task, ItemStatus.Open, Actor, null, cancellation);

            return;
        }

        await db.SaveChangesAsync(cancellation);
    }

    // "Waiting for AT-1, Q-1" without Q-1 is "Waiting for AT-1"; a hold that names only the item, or has another shape, goes.
    private static string? WithoutItem(string reason, string dependencyId)
    {
        if (!Names(reason, dependencyId))
            return reason;

        var match = HoldItems.Match(reason);

        if (!match.Success)
            return null;

        var kept = match.Groups["ids"].Value.Split(',', StringSplitOptions.TrimEntries).Where(id => id != dependencyId).ToList();

        return kept.Count == 0 ? null : match.Groups["prefix"].Value + string.Join(", ", kept);
    }

    private static string WithoutDependency(string? data, string dependencyId)
    {
        var node = JsonNode.Parse(data ?? "{}")?.AsObject() ?? new JsonObject();
        var kept = ItemData.StringsOf(data, DependsOn).Where(id => id != dependencyId).ToList();

        node[DependsOn] = JsonSerializer.SerializeToNode(kept, Json);

        return node.ToJsonString(Json);
    }

    private static List<string> HeldReasonsOf(LocalItem task) => JsonSerializer.Deserialize<List<string>>(task.HeldBy, Json) ?? [];

    // The id as a whole word, so HT-1-001 never matches HT-1-0012.
    private static bool Names(string reason, string id) => Regex.IsMatch(reason, $@"(?<![\w-]){Regex.Escape(id)}(?![\w-])");
}
