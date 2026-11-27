using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Domain.Tasks;

// Whether a person is behind a task (user decision 2026-11-27: only then are their hours asked): they created it, or they started
// the run that is ending. A schedule's task never counts as created by them, though an old one says "user" (OpenAgentTasks).
public static class PersonTasks
{
    private const string InProgress = "in-progress";

    public static async Task<bool> IsFromPersonAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        return IsCreatedByPerson(task) || await IsLastStartedByPersonAsync(db, task.Id, cancellation);
    }

    private static bool IsCreatedByPerson(LocalItem task)
    {
        return ItemData.StringOf(task.Data, ItemData.CreatedBy) == ItemData.CreatedByUser && !ItemData.Has(task.Data, ItemData.ScheduleId);
    }

    private static async Task<bool> IsLastStartedByPersonAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var starter = await db.StatusHistories.AsNoTracking()
            .Where(row => row.EntityKind == EntityKind.Item && row.EntityId == taskId && row.ToStatus == InProgress)
            .OrderByDescending(row => row.Id)
            .Select(row => row.Actor)
            .FirstOrDefaultAsync(cancellation);

        return starter == TaskClaims.PersonStartActor;
    }
}
