using Microsoft.EntityFrameworkCore;
using PowerLoom.AdoIntegration.Client;
using PowerLoom.AdoIntegration.Client.Models;
using PowerLoom.AdoIntegration.Features.SyncPbis.Models;
using PowerLoom.Contracts;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Features.Flows;
using PowerLoom.Infrastructure.Text;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// `ado.newTask` (user decision 2026-11-09): an ADO Task of the sync's scope that the vault hasn't seen before, for a vault whose ADO
// sync Flow handles. The seen ids are the vault's recorded `ado.newTask` events. The first Flow-mode run, and the first one after
// Management handled the vault, seeds every Task there is as seen: nothing fires for old ones, nor for those that arrived while
// Management handled the vault (no burst of paid runs on a switch back). A Task fires once its parent is in
// PowerLoom, and runs on that parent's top-level PBI (a Task under a child item runs on the child's PBI).
public sealed class NewTaskTriggers(PowerLoomDbContext db, SyncTriggerPublisher triggers)
{
    public const string SeededSetting = "newTaskTriggerSeeded";

    // The count of events published.
    public async Task<int> RunAsync(string vault, IReadOnlyList<SprintTask> tasks, IAdoClient client, CancellationToken cancellation)
    {
        if (!await triggers.IsFlowAsync(vault, SyncHandlerKinds.Ado, cancellation))
        {
            await VaultSettings.DeleteAsync(db, vault, SeededSetting, cancellation);

            return 0;
        }

        if (await VaultSettings.ReadRawAsync(db, vault, SeededSetting, cancellation) is null)
        {
            await SeedAsync(vault, tasks, cancellation);

            return 0;
        }

        var fresh = await FreshTasksAsync(vault, tasks, cancellation);

        return fresh.Count == 0 ? 0 : await triggers.PublishUnrecordedAsync(await RaisedAsync(vault, fresh, client, cancellation), cancellation);
    }

    private async Task SeedAsync(string vault, IReadOnlyList<SprintTask> tasks, CancellationToken cancellation)
    {
        await FlowTriggerEvents.SeedAsync(db, vault, FlowTriggers.NewTask, tasks.Select(task => (task.Id.ToString(), task.Title, task.ParentId)).ToList(), cancellation);
        await VaultSettings.SaveAsync(db, vault, SeededSetting, true, cancellation);
    }

    // Not seen, and under a PBI the vault has; each with the top-level PBI it runs on.
    private async Task<List<(SprintTask Task, int PbiId)>> FreshTasksAsync(string vault, IReadOnlyList<SprintTask> tasks, CancellationToken cancellation)
    {
        var seen = await FlowTriggerEvents.RecordedAsync(db, vault, FlowTriggers.NewTask, tasks.Select(task => task.Id.ToString()).ToList(), cancellation);
        var unseen = tasks.Where(task => task.ParentId is not null && !seen.Contains(task.Id.ToString())).ToList();
        var parents = unseen.Select(task => task.ParentId!.Value).Distinct().ToList();
        var known = await db.WorkItems.AsNoTracking().Where(item => item.Vault == vault && parents.Contains(item.AdoId)).Select(item => new { item.AdoId, Top = item.ParentId ?? item.AdoId }).ToListAsync(cancellation);
        var topOf = known.ToDictionary(item => item.AdoId, item => item.Top);

        return unseen.Where(task => topOf.ContainsKey(task.ParentId!.Value)).Select(task => (task, topOf[task.ParentId!.Value])).ToList();
    }

    // The descriptions are read only for the new Tasks, not with every sync's Task list.
    private async Task<List<SyncTriggerRaised>> RaisedAsync(string vault, List<(SprintTask Task, int PbiId)> fresh, IAdoClient client, CancellationToken cancellation)
    {
        var items = await client.GetWorkItemsAsync(fresh.Select(item => item.Task.Id).ToList(), [AdoFields.Description], cancellation);
        var descriptions = items.ToDictionary(item => item.Id, DescriptionOf);

        return fresh.Select(item => Raised(vault, item.Task, item.PbiId, descriptions.GetValueOrDefault(item.Task.Id, ""))).ToList();
    }

    private static string DescriptionOf(AdoWorkItem item)
    {
        return item.Fields.TryGetValue(AdoFields.Description, out var html) && html.GetString() is { Length: > 0 } text ? HtmlMarkdown.Convert(text) : "";
    }

    private static SyncTriggerRaised Raised(string vault, SprintTask task, int pbiId, string description)
    {
        return new SyncTriggerRaised(vault, FlowTriggers.NewTask, task.Id.ToString(), new SyncTriggerPayload(task.Title, description, PbiId: pbiId));
    }
}
