using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Schedule;

// Asks the user before a schedule is saved (a run whose approval is ask): one open proposal per vault, which the run doesn't
// wait for.
public sealed class ScheduleProposals(PowerLoomDbContext db, ScheduleService schedule, ScheduleInputReader inputs, ScheduleStore store)
{
    public async Task<Outcome<ProposedSchedule>> ProposeAsync(string vault, SaveScheduleRequest request, CancellationToken cancellation)
    {
        var problem = await schedule.SaveProblemAsync(request, cancellation);

        if (problem is not null)
            return Outcome<ProposedSchedule>.Failure(Problem.Invalid(problem));

        var forecast = await schedule.ForecastAsync(vault, request, cancellation);

        if (!forecast.Ok)
            return Outcome<ProposedSchedule>.Failure(forecast.Problem);

        var itemId = forecast.Value.Diff.IsEmpty() ? null : await AskAsync(vault, request, forecast.Value.Diff, cancellation);

        return Outcome<ProposedSchedule>.Success(new ProposedSchedule(forecast.Value, itemId));
    }

    // In one transaction under the vault's turn, so two proposals can't both stay open.
    private async Task<string> AskAsync(string vault, SaveScheduleRequest request, ScheduleDiff diff, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await store.TakeTurnAsync(vault, cancellation);
        await CancelOpenAsync(vault, request, cancellation);

        var itemId = await CreateAsync(vault, request, diff, cancellation);

        await transaction.CommitAsync(cancellation);

        return itemId;
    }

    private async Task CancelOpenAsync(string vault, SaveScheduleRequest request, CancellationToken cancellation)
    {
        var open = await ScheduleProposalItem.All(db)
            .Where(item => item.Vault == vault && (item.Status == ItemStatus.Open || item.Status == ItemStatus.InProgress))
            .ToListAsync(cancellation);

        foreach (var item in open)
            await ItemStatusChange.SetAsync(db, item, ItemStatus.Cancelled, request.Actor, request.RunId, cancellation);
    }

    private async Task<string> CreateAsync(string vault, SaveScheduleRequest request, ScheduleDiff diff, CancellationToken cancellation)
    {
        var summary = new ScheduleDiffSummary(diff.AddedSlots.Count, diff.RemovedSlots.Count, diff.ChangedItems);
        var context = await inputs.ContextAsync(vault, cancellation);
        var titles = await TitlesAsync(diff.ChangedItems, cancellation);
        var body = ScheduleProposalText.BodyOf(summary, titles, context.WorkHours.TimeZone);
        var data = ScheduleProposalItem.DataOf(new ScheduleProposalMarker(request, summary));

        return await HumanTasks.CreateAsync(db, new NewHumanTask(null, ScheduleProposalText.TitleOf(summary), body, request.RunId, data, vault), cancellation);
    }

    private async Task<Dictionary<ItemKey, string>> TitlesAsync(IReadOnlyList<ItemChange> changes, CancellationToken cancellation)
    {
        var pbiIds = changes.Select(change => change.PbiId).OfType<int>().ToList();
        var taskIds = changes.Select(change => change.TaskId).OfType<string>().ToList();
        var pbis = await db.WorkItems.Where(pbi => pbiIds.Contains(pbi.AdoId)).Select(pbi => new { pbi.AdoId, pbi.Title }).ToListAsync(cancellation);
        var tasks = await db.LocalItems.Where(task => taskIds.Contains(task.Id)).Select(task => new { task.Id, task.Title }).ToListAsync(cancellation);

        return pbis.Select(pbi => KeyValuePair.Create(new ItemKey(pbi.AdoId, null), pbi.Title))
            .Concat(tasks.Select(task => KeyValuePair.Create(new ItemKey(null, task.Id), task.Title)))
            .ToDictionary();
    }
}
