using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Pbis;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using DocumentKinds = PowerLoom.Domain.Pbis.LinkedDocuments;

namespace PowerLoom.Domain.Tasks;

// Why an agent may not start a task yet (empty = it may): one check per AgentConfig `waitFor` key, reading the
// database only, so the dispatcher can check every task on every run (PowerLoom's validateTask).
public static class TaskValidation
{
    public const string HumanItems = "humanItems";
    public const string LinkedDocuments = "linkedDocuments";
    public const string Drafts = "drafts";
    public const string OtherAgentTasks = "otherAgentTasks";

    private static readonly string[] Known = [HumanItems, LinkedDocuments, Drafts, OtherAgentTasks];
    private static readonly string[] UnmergedDrafts = ["pending", "created", "appended"];
    private static readonly KebabCaseNameTranslator Labels = new();

    public static Task<List<string>> ValidateAsync(PowerLoomDbContext db, LocalItem task, string agentId, IReadOnlyList<string> waitFor, bool webAccess, CancellationToken cancellation)
    {
        return ValidateAsync(db, task, agentId, waitFor, webAccess, null, cancellation);
    }

    // `waivedExecution`: an Auto orchestrated flow's Coordinator is woken to resolve what waits in that execution (CoordinatorWake), so the
    // execution's own items hold it neither as dependencies nor as items for a person.
    public static async Task<List<string>> ValidateAsync(PowerLoomDbContext db, LocalItem task, string agentId, IReadOnlyList<string> waitFor, bool webAccess, string? waivedExecution, CancellationToken cancellation)
    {
        var reasons = WebAccessMissing(task, agentId, webAccess).Concat(waitFor.Where(key => !Known.Contains(key)).Select(key => $"Unknown blocker \"{key}\" in the agent's config")).ToList();

        reasons.AddRange(await AccessMissingAsync(db, task, cancellation));
        reasons.AddRange(await DependenciesOpenAsync(db, task, waivedExecution, cancellation));

        // The waitFor checks are about the task's PBI; a task without one (e.g. a chat draft's tech-writer task) has
        // none to wait for.
        if (task.PbiId is null)
            return reasons;

        foreach (var key in waitFor.Where(Known.Contains))
            reasons.AddRange(await CheckAsync(db, key, agentId, task, webAccess, waivedExecution, cancellation));

        return reasons;
    }

    private static Task<List<string>> CheckAsync(PowerLoomDbContext db, string key, string agentId, LocalItem task, bool webAccess, string? waivedExecution, CancellationToken cancellation)
    {
        var pbiId = task.PbiId!.Value;

        return key switch
        {
            HumanItems => OpenHumanItemsAsync(db, pbiId, task, waivedExecution, cancellation),
            LinkedDocuments => DocumentsWithoutContentAsync(db, pbiId, webAccess, cancellation),
            Drafts => UnmergedDraftsAsync(db, agentId, task.Vault, pbiId, cancellation),
            _ => OtherAgentsOpenTasksAsync(db, agentId, task, cancellation),
        };
    }

    // Always checked, not a waitFor box: a task that needs the web can't be done without web access (user decision
    // 2026-10-02).
    private static IEnumerable<string> WebAccessMissing(LocalItem task, string agentId, bool webAccess)
    {
        var needsWeb = task.Data is not null && JsonDocument.Parse(task.Data).RootElement.TryGetProperty("needsWeb", out var flag) && flag.ValueKind == JsonValueKind.True;

        return needsWeb && !webAccess ? [$"Needs web access: turn it on in {agentId}'s Config, or delete this task"] : [];
    }

    // Always checked, not a waitFor box: a task anchored to an open access request (a tool was refused for access, the
    // runner asked a person) waits for that fix (user decision 2026-10-13); the task runs again when it's closed.
    private static async Task<IEnumerable<string>> AccessMissingAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var open = await AccessAnchors.OpenAnchorsAsync(db, task, cancellation);

        return open.Count > 0 ? [$"Waiting for access: {string.Join(", ", open)}"] : [];
    }

    // Always checked, not a waitFor box: the agent that created the task said what must close first, and a gated hand-off
    // how it must close (HandoffGates), so every start, a Re-run's too, passes the gate.
    private static async Task<IEnumerable<string>> DependenciesOpenAsync(PowerLoomDbContext db, LocalItem task, string? waivedExecution, CancellationToken cancellation)
    {
        var open = await TaskDependencies.OpenDependenciesAsync(db, task, waivedExecution, cancellation);
        var refusals = await HandoffGates.RefusalsAsync(db, task, cancellation);
        var waiting = open.Count > 0 ? [$"Waiting for {string.Join(", ", open)}"] : new List<string>();
        var deadlocks = await DeadlocksAsync(db, task, open, cancellation);

        return [.. waiting, .. deadlocks, .. refusals];
    }

    // A dependency that waits for this task, directly or through others, would never close: the hold names both, and the chain between them.
    private static async Task<List<string>> DeadlocksAsync(PowerLoomDbContext db, LocalItem task, List<string> open, CancellationToken cancellation)
    {
        var circular = await DependencyCycles.ReachingAsync(db, open, [task.Id], cancellation);
        var reasons = new List<string>();

        foreach (var dependency in circular.Order())
            reasons.Add(DependencyCycles.DeadlockReason(task.Id, dependency, await DependencyCycles.ChainAsync(db, dependency, task.Id, cancellation)));

        return reasons;
    }

    // Findings are vault upkeep for the user, not PBI work, so they hold no agent (user decision 2026-10-02). Neither do fact
    // proposals (vault upkeep too) nor questions marked `blocking: false` (user decision 2026-11-20); a question without the mark holds.
    // A time question (`data.timeSpent`) asks about finished work, so it holds none.
    private static async Task<List<string>> OpenHumanItemsAsync(PowerLoomDbContext db, int pbiId, LocalItem task, string? waivedExecution, CancellationToken cancellation)
    {
        var waived = WaivedItemsOf(task).ToArray();
        var ids = await db.Database
            .SqlQuery<string>($"select id as \"Value\" from local_item where pbi_id = {pbiId} and assignee = {HumanTasks.Assignee} and kind <> {ItemKinds.Finding} and status in ('open', 'in-progress') and data->'timeSpent' is null and not (kind = {ItemKinds.Question} and (data->{ItemData.FactProposalKey} is not null or coalesce(data->'blocking' = 'false'::jsonb, false))) and ({waivedExecution}::text is null or flow_execution_id is distinct from {waivedExecution}) and id <> all({waived}) order by id")
            .ToListAsync(cancellation);

        return ids.Count > 0 ? [$"Waiting for you: {string.Join(", ", ids)}"] : [];
    }

    // A linked document is settled when its content is attached or the user closed the task asking for it. An agent with
    // web access reads a web page itself (user decision 2026-10-14), so only the others wait for one.
    private static async Task<List<string>> DocumentsWithoutContentAsync(PowerLoomDbContext db, int pbiId, bool webAccess, CancellationToken cancellation)
    {
        var pbi = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == pbiId).Select(row => new { row.DescriptionMd, row.AcceptanceCriteriaMd }).SingleOrDefaultAsync(cancellation);
        var attached = await db.Attachments.AsNoTracking().Where(row => row.PbiId == pbiId && row.SourceUrl != null).Select(row => row.SourceUrl!).ToListAsync(cancellation);
        var declined = await db.LocalItems.FromSql($"select * from local_item where pbi_id = {pbiId} and kind = 'human' and status in ('done', 'cancelled') and data->>'url' is not null").Select(item => item.Data!).ToListAsync(cancellation);
        var settled = attached.Concat(declined.Select(UrlOf).Where(url => url is not null).Select(url => url!)).Select(DocumentKinds.DocumentUrl).ToHashSet();
        var missing = pbi is null ? [] : UrlText.PbiLinkedUrls(pbi.DescriptionMd, pbi.AcceptanceCriteriaMd).Where(url => !settled.Contains(url) && !(webAccess && DocumentKinds.KindOf(url) == DocumentKinds.Web));

        return missing.Select(url => $"Linked document without content: {url}").ToList();
    }

    // A draft holds an agent back only while a merge task for it is open or running (user decision 2026-11-11: no sync or scan makes
    // merge tasks any more, so a draft nobody was asked to merge would hold every agent forever). Drafts the agent itself captured
    // don't hold it back either, nor do drafts whose merge task is blocked. Unmerged drafts show in the PBI note's "Vault drafts" table
    // (PipelineRegions), so a person sees them.
    private static async Task<List<string>> UnmergedDraftsAsync(PowerLoomDbContext db, string agentId, string vault, int pbiId, CancellationToken cancellation)
    {
        var drafts = await db.VaultCaptures.AsNoTracking()
            .Where(capture => capture.PbiId == pbiId && UnmergedDrafts.Contains(capture.Status))
            .Join(db.AgentRuns.AsNoTracking(), capture => capture.RunId, run => run.Id, (capture, run) => new { capture.Name, run.Stage })
            .ToListAsync(cancellation);
        var beingMerged = await DraftsBeingMergedAsync(db, vault, cancellation);
        var names = drafts.Where(draft => draft.Stage != agentId && beingMerged.Contains(draft.Name)).Select(draft => draft.Name).ToList();

        return names.Count > 0 ? [$"Vault drafts not merged: {string.Join(", ", names)}"] : [];
    }

    private static async Task<HashSet<string>> DraftsBeingMergedAsync(PowerLoomDbContext db, string vault, CancellationToken cancellation)
    {
        var names = await db.Database
            .SqlQuery<string>($"select data->>'draft' as \"Value\" from local_item where vault = {vault} and kind = 'docs' and status in ('open', 'in-progress') and data->>'draft' is not null")
            .ToListAsync(cancellation);

        return names.ToHashSet();
    }

    // Other agents' work is the PBI's open agent tasks of another kind (e.g. design waits for research), whoever takes them. A
    // Management task ignores the tasks of flow executions; a task of an execution ignores that execution's own tasks and waits only
    // for work outside it (user decision 2026-11-11). Work that itself waits for this task (or, in an execution, for any task of it)
    // is not waited for: each would wait for the other.
    private static async Task<List<string>> OtherAgentsOpenTasksAsync(PowerLoomDbContext db, string agentId, LocalItem task, CancellationToken cancellation)
    {
        var mine = AgentStages.AssigneeOf(agentId);
        var waived = WaivedItemsOf(task);
        var others = await PipelineOf(db, task).AsNoTracking()
            .Where(item => item.PbiId == task.PbiId && item.Assignee.StartsWith("agent:") && item.Assignee != mine && item.Kind != task.Kind && (item.Status == ItemStatus.Open || item.Status == ItemStatus.InProgress) && !waived.Contains(item.Id))
            .OrderBy(item => item.Id).ToListAsync(cancellation);

        if (others.Count == 0)
            return [];

        var circular = await DependencyCycles.ReachingAsync(db, others.Select(other => other.Id).ToList(), await AskingTaskIdsAsync(db, task, cancellation), cancellation);

        return others.Where(other => !circular.Contains(other.Id)).Select(other => $"Waiting for {AgentStages.WorkerOf(other)}: {other.Id}").ToList();
    }

    // The task and, in an execution, the execution's other tasks: work that waits for any of them can't be waited for by the task.
    private static async Task<List<string>> AskingTaskIdsAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        if (task.FlowExecutionId is not { } executionId)
            return [task.Id];

        return await db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where flow_execution_id = {executionId}").ToListAsync(cancellation);
    }

    // The items a person took off what this task waits for (Remove dependency): the PBI-wide checks leave them out from then on.
    private static List<string> WaivedItemsOf(LocalItem task) => ItemData.StringsOf(task.Data, ItemData.WaivedItemsKey);

    private static IQueryable<LocalItem> PipelineOf(PowerLoomDbContext db, LocalItem task)
    {
        return task.FlowExecutionId is { } executionId ? FlowTasks.OutsideExecution(db, executionId) : FlowTasks.OutsideFlows(db);
    }

    private static string? UrlOf(string data)
    {
        using var document = JsonDocument.Parse(data);

        return document.RootElement.TryGetProperty("url", out var url) && url.ValueKind == JsonValueKind.String ? url.GetString() : null;
    }
}
