using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.Notes.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Features.Vaults.WorkHours;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Schedule;

// What a vault's forecast is computed from: its open PBIs and tasks that have a latest estimate with stages, its work hours
// and its current sprint.
public sealed class ScheduleInputReader(PowerLoomDbContext db, WorkHoursSettingsStore workHours)
{
    // Both written by the ADO sync.
    private const string CurrentSprintKey = "currentSprint";
    private const string CurrentSprintDatesKey = "currentSprintDates";

    private static readonly PipelineStatus[] Over = [PipelineStatus.Done, PipelineStatus.Closed, PipelineStatus.Stale];
    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.InProgress, ItemStatus.Blocked];

    // `design` is planning's former kind: either one left to do keeps the planning stage open.
    private static readonly string[] PlanningKinds = [ItemKinds.Planning, ItemKinds.Design];

    public async Task<ScheduleContext> ContextAsync(string vault, CancellationToken cancellation)
    {
        var hours = await workHours.ReadAsync(vault, cancellation);
        var sprintPath = await VaultSettings.ReadAsync<string>(db, vault, CurrentSprintKey, cancellation);
        var sprintDates = await VaultSettings.ReadAsync<SprintDates>(db, vault, CurrentSprintDatesKey, cancellation);

        return new ScheduleContext(hours, sprintPath, sprintDates?.Finish);
    }

    public async Task<IReadOnlyList<ForecastItem>> ItemsAsync(string vault, string? sprintPath, CancellationToken cancellation)
    {
        var pbis = await PbisAsync(vault, sprintPath, cancellation);
        var tasks = await TasksAsync(vault, cancellation);

        return [.. pbis, .. tasks];
    }

    private async Task<List<ForecastItem>> PbisAsync(string vault, string? sprintPath, CancellationToken cancellation)
    {
        var rows = await db.WorkItems.AsNoTracking()
            .Where(pbi => pbi.Vault == vault && !Over.Contains(pbi.PipelineStatus))
            .Select(pbi => new
            {
                pbi.AdoId,
                pbi.Priority,
                pbi.BacklogPriority,
                pbi.CreatedAt,
                InCurrentSprint = sprintPath != null && pbi.IterationPath == sprintPath,
                Stages = db.PbiEstimates.Where(estimate => estimate.PbiId == pbi.AdoId)
                    .OrderByDescending(estimate => estimate.CreatedAt).ThenByDescending(estimate => estimate.Id)
                    .Select(estimate => estimate.Stages)
                    .FirstOrDefault(),
                FinishedKinds = db.LocalItems
                    .Where(done => done.PbiId == pbi.AdoId && done.Status == ItemStatus.Done
                        && !db.LocalItems.Any(left => left.PbiId == pbi.AdoId && Waiting.Contains(left.Status)
                            && (left.Kind == done.Kind || (PlanningKinds.Contains(left.Kind) && PlanningKinds.Contains(done.Kind)))))
                    .Select(done => done.Kind)
                    .ToList(),
            })
            .Where(row => row.Stages != null)
            .ToListAsync(cancellation);

        return rows.Select(row => new ForecastItem(new ItemKey(row.AdoId, null), row.Priority, row.InCurrentSprint, row.BacklogPriority, row.CreatedAt, StagesOf(row.Stages), row.FinishedKinds)).ToList();
    }

    // A task without a PBI is its own only task, and it is still to do: none of its stages is finished.
    private async Task<List<ForecastItem>> TasksAsync(string vault, CancellationToken cancellation)
    {
        var rows = await db.LocalItems.AsNoTracking()
            .Where(task => task.Vault == vault && task.PbiId == null && Waiting.Contains(task.Status))
            .Select(task => new
            {
                task.Id,
                task.Priority,
                task.CreatedAt,
                Stages = db.TaskEstimates.Where(estimate => estimate.TaskId == task.Id)
                    .OrderByDescending(estimate => estimate.CreatedAt).ThenByDescending(estimate => estimate.Id)
                    .Select(estimate => estimate.Stages)
                    .FirstOrDefault(),
            })
            .Where(row => row.Stages != null)
            .ToListAsync(cancellation);

        return rows.Select(row => new ForecastItem(new ItemKey(null, row.Id), row.Priority, false, null, row.CreatedAt, StagesOf(row.Stages), [])).ToList();
    }

    private static IReadOnlyList<EstimateStage> StagesOf(string? json) => NoteJson.List<EstimateStage>(json);
}
