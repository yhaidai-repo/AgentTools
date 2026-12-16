using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.HumanSteps;
using PowerLoom.Domain.Tasks.HumanSteps.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Agents.RunOutputs;

// Writes one item of a run's commit: numbered by PowerLoom, placed in its flow step when it has one, its hand-off recorded with it,
// and an item of an Auto run answered with its suggested default (through the item status path, so the hand-off that carries it closes too).
public static class ItemWriter
{
    private static readonly KebabCaseNameTranslator Labels = new();
    private static readonly ItemStatus[] OpenStatuses = [ItemStatus.Open, ItemStatus.InProgress];

    public static async Task<(string? Id, bool Created)> WriteAsync(OutputContext context, ItemSpec given, CancellationToken cancellation)
    {
        var db = context.Db;
        var spec = await ItemRunLink.ApplyAsync(context, given, cancellation);

        if (spec.UniqueKey && await KeyExistsAsync(db, spec, cancellation))
            return (null, false);

        if (spec.Attach is { } attach && await OpenItemAsync(db, spec, attach, cancellation) is { } open)
            return await JoinAsync(context, spec, open.Id, spec.Waits ?? [], cancellation);

        var placement = spec.Flow is null ? null : await ItemPlacement.DecideAsync(db, spec.Flow, cancellation);

        if (placement?.Kind == ItemPlacementKind.Attach)
            return await JoinAsync(context, spec, placement.Existing!.Id, ItemPlacement.WaitsOf(spec, placement), cancellation, placement.Existing);

        return (await CreateAsync(context, spec, placement, cancellation), true);
    }

    private static async Task<string> CreateAsync(OutputContext context, ItemSpec spec, ItemPlacementDecision? placement, CancellationToken cancellation)
    {
        var db = context.Db;
        var id = spec.PbiId is { } pbiId && !spec.GlobalNumber ? await ItemIds.NextAsync(db, spec.Prefix, pbiId, cancellation) : await ItemIds.NextGlobalAsync(db, spec.Prefix, cancellation);
        var assignee = placement is null ? spec.Assignee : spec.Flow!.NodeAssignee;
        var data = await WithCreatingTaskModelAsync(context, DataOf(spec, placement), assignee, placement, cancellation);
        var item = new LocalItem
        {
            Id = id, Kind = spec.Kind, PbiId = spec.PbiId, ParentId = spec.ParentId, FlowExecutionId = spec.FlowExecutionId, Vault = await VaultOfAsync(db, spec, cancellation), Title = spec.Title, Status = StatusOf(spec.Status),
            Assignee = assignee, Body = spec.Body, Data = data.ToJsonString(), HeldBy = "[]", CreatedByRun = spec.CreatedByRun ? context.RunId : null,
        };

        db.LocalItems.Add(item);
        await db.SaveChangesAsync(cancellation);
        await HandoffWriter.WriteAsync(db, spec.Handoff, context.RunId, id, cancellation);
        await AutoAnswerAsync(context, spec, item, cancellation);
        RememberSettingsAsked(context, item);

        return id;
    }

    // A person's task may ask for PBI settings the PBI already has (repos the same commit wrote): it closes once the step is committed.
    private static void RememberSettingsAsked(OutputContext context, LocalItem item)
    {
        if (item.Kind != ItemKinds.Human)
            return;

        context.SettingsPbis.UnionWith(PbiStepTargets.ReadAll(item.Data).OfType<PbiStepTarget>().Select(target => target.AdoId));
    }

    // A node's own task carries the node's markers and waits; any other placement keeps the creating task's round.
    private static JsonObject DataOf(ItemSpec spec, ItemPlacementDecision? placement)
    {
        var data = JsonNode.Parse(spec.Data.GetRawText())!.AsObject();

        if (spec.Flow is null || placement is null)
            return data;

        ItemPlacement.Merged(data, placement.Kind == ItemPlacementKind.Node ? spec.Flow.NodeData : spec.Flow.NotNodeData);
        data["dependsOn"] = JsonSerializer.SerializeToNode(ItemPlacement.WaitsOf(spec, placement));

        return data;
    }

    // The creating task's model goes on to the agent tasks its run makes (KI-063); a node's own task keeps the model the execution's target gives it.
    private static async Task<JsonObject> WithCreatingTaskModelAsync(OutputContext context, JsonObject data, string assignee, ItemPlacementDecision? placement, CancellationToken cancellation)
    {
        if (!assignee.StartsWith("agent:") || placement?.Kind == ItemPlacementKind.Node || data.ContainsKey(RunModels.Key))
            return data;

        var link = await ItemRunLink.TaskLinkAsync(context, cancellation);

        if (link.RunModel is { } model)
            data[RunModels.Key] = JsonNode.Parse(model.GetRawText());

        return data;
    }

    // The hand-off joins an item that exists: the node's open task, which waits for the sender too, or the open follow-up.
    private static async Task<(string? Id, bool Created)> JoinAsync(OutputContext context, ItemSpec spec, string itemId, List<string> waits, CancellationToken cancellation, LocalItem? known = null)
    {
        var item = known ?? await context.Db.LocalItems.SingleAsync(row => row.Id == itemId, cancellation);

        if (spec.Flow is not null)
            await AddWaitsAsync(context, item, waits, cancellation);

        await HandoffWriter.WriteAsync(context.Db, spec.Handoff, context.RunId, itemId, cancellation);

        return (itemId, false);
    }

    // A task that already waits for the item (the hand-off's sender waits for the task it hands to) is not waited for in return: each would wait for the other.
    private static async Task AddWaitsAsync(OutputContext context, LocalItem item, List<string> waits, CancellationToken cancellation)
    {
        var data = JsonNode.Parse(item.Data ?? "{}")!.AsObject();
        var earlier = data["dependsOn"]?.AsArray().Select(node => node!.GetValue<string>()) ?? [];

        // A call that joins the task may name it, as one it depends on: waiting for itself, it would never start.
        var others = waits.Where(id => id != item.Id).ToList();
        var dropped = await DependencyCycles.ClosingIdsAsync(context.Db, item.Id, others, cancellation);

        await RunOutputLines.AppendAsync(context.Db, context.RunId, dropped.Select(id => DependencyCycles.NotWaitingLine(item.Id, id)).ToList(), cancellation);

        data["dependsOn"] = JsonSerializer.SerializeToNode(earlier.Concat(others.Where(id => !dropped.Contains(id))).Distinct());
        item.Data = data.ToJsonString();
        await context.Db.SaveChangesAsync(cancellation);
    }

    private static async Task AutoAnswerAsync(OutputContext context, ItemSpec spec, LocalItem item, CancellationToken cancellation)
    {
        if (spec.AutoAnswer is not { } answer)
            return;

        var data = JsonNode.Parse(item.Data ?? "{}")!.AsObject();

        ItemPlacement.Merged(data, answer.Data);
        item.Data = data.ToJsonString();
        item.Resolution = AutoResolutionOf(item.Data, answer);
        await ItemStatusChange.SetAsync(context.Db, item, AutoStatusOf(item.Kind), "auto", context.RunId, cancellation);
    }

    // A form's answer reads like a person's (HandoffGates reads a review's decision from it); an item without a form keeps the run's line.
    private static string? AutoResolutionOf(string data, ItemAutoAnswer answer)
    {
        if (!AnswerForms.Has(data))
            return answer.Resolution;

        return FormAnswerText.Resolution(AnswerForms.Read(data).Value!, ItemAnswers.Read(data)!);
    }

    // A person finishes a human task and answers a question.
    private static ItemStatus AutoStatusOf(string kind) => kind == ItemKinds.Human ? ItemStatus.Done : ItemStatus.Answered;

    private static async Task<bool> KeyExistsAsync(PowerLoomDbContext db, ItemSpec spec, CancellationToken cancellation)
    {
        var key = JsonNode.Parse(spec.Data.GetRawText())!["key"]?.GetValue<string>();

        // Two steps for the same PBI and key meet one item: the second waits for the first and then finds it.
        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"item-key:{spec.PbiId}:{key}"}, 0))", cancellation);

        var found = await db.Database.SqlQuery<int>($"select 1 as \"Value\" from local_item where pbi_id is not distinct from {spec.PbiId}::int and data->>'key' = {key}").ToListAsync(cancellation);

        return found.Count > 0;
    }

    private static async Task<LocalItem?> OpenItemAsync(PowerLoomDbContext db, ItemSpec spec, ItemAttachSpec attach, CancellationToken cancellation)
    {
        return await db.LocalItems.Where(item => item.PbiId == spec.PbiId && item.Kind == attach.Kind && OpenStatuses.Contains(item.Status) && item.Id != attach.ExcludeTaskId).OrderBy(item => item.Id).FirstOrDefaultAsync(cancellation);
    }

    private static async Task<string> VaultOfAsync(PowerLoomDbContext db, ItemSpec spec, CancellationToken cancellation)
    {
        if (spec.Vault is not null)
            return spec.Vault;

        return await db.WorkItems.AsNoTracking().Where(row => row.AdoId == spec.PbiId).Select(row => row.Vault).SingleAsync(cancellation);
    }

    private static ItemStatus StatusOf(string status) => Enum.GetValues<ItemStatus>().First(candidate => Labels.TranslateMemberName(candidate.ToString()) == status);
}
