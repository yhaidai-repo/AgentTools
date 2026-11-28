using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Schedule;

// The titles of planned PBIs and tasks, as proposals and calendar events name them.
public sealed class ScheduleTitles(PowerLoomDbContext db)
{
    public async Task<Dictionary<ItemKey, string>> OfAsync(IReadOnlyList<ItemKey> items, CancellationToken cancellation)
    {
        var pbiIds = items.Select(item => item.PbiId).OfType<int>().ToList();
        var taskIds = items.Select(item => item.TaskId).OfType<string>().ToList();
        var pbis = await db.WorkItems.Where(pbi => pbiIds.Contains(pbi.AdoId)).Select(pbi => new { pbi.AdoId, pbi.Title }).ToListAsync(cancellation);
        var tasks = await db.LocalItems.Where(task => taskIds.Contains(task.Id)).Select(task => new { task.Id, task.Title }).ToListAsync(cancellation);

        return pbis.Select(pbi => KeyValuePair.Create(new ItemKey(pbi.AdoId, null), pbi.Title))
            .Concat(tasks.Select(task => KeyValuePair.Create(new ItemKey(null, task.Id), task.Title)))
            .ToDictionary();
    }
}
