using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Schedule.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Schedule;

// The saved schedule of a vault (`schedule_slot`, `schedule_save`).
public sealed class ScheduleStore(PowerLoomDbContext db)
{
    public async Task<SavedWorkSchedule> ReadAsync(string vault, ScheduleContext context, CancellationToken cancellation)
    {
        var savedAt = await db.ScheduleSaves.Where(save => save.Vault == vault).MaxAsync(save => (DateTime?)save.SavedAt, cancellation);
        var rows = await db.ScheduleSlots.AsNoTracking()
            .Where(slot => slot.Vault == vault)
            .Select(slot => new
            {
                Slot = new PlannedSlot(slot.PbiId, slot.TaskId, slot.Stage, slot.Kind, slot.StartsAt, slot.EndsAt, slot.BoundStartsAt, slot.BoundEndsAt, slot.Locked),
                InCurrentSprint = context.SprintPath != null && slot.Pbi != null && slot.Pbi.IterationPath == context.SprintPath,
            })
            .ToListAsync(cancellation);
        var slots = SlotOrder.Sort(rows.Select(row => row.Slot));
        var sprintPbis = rows.Where(row => row.InCurrentSprint).Select(row => row.Slot.PbiId).OfType<int>().ToHashSet();
        var deadline = new SprintDeadline(context.SprintFinish, context.WorkHours.TimeZone, sprintPbis);

        return new SavedWorkSchedule(savedAt, slots, ItemDatesRules.Of(slots, deadline));
    }

    // Two saves of one vault take turns until the surrounding transaction ends, so each compares with what the other wrote.
    public Task TakeTurnAsync(string vault, CancellationToken cancellation)
    {
        return db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({$"schedule:{vault}"}, 0))", cancellation);
    }

    // Inside the caller's transaction: the vault's slots become these.
    public async Task ReplaceAsync(IReadOnlyList<PlannedSlot> slots, ScheduleSave save, CancellationToken cancellation)
    {
        await db.ScheduleSlots.Where(slot => slot.Vault == save.Vault).ExecuteDeleteAsync(cancellation);

        db.ScheduleSlots.AddRange(slots.Select(slot => RowOf(slot, save)));
        db.ScheduleSaves.Add(save);

        await db.SaveChangesAsync(cancellation);
    }

    public static ScheduleSave SaveOf(string vault, SaveScheduleRequest request, DateTime savedAt) => new()
    {
        Vault = vault,
        SavedAt = savedAt,
        Actor = request.Actor,
        RunId = request.RunId,
        Ratios = NoteJson.Serialize(new CalibrationRatios(request.Stages, request.UserTotal)),
    };

    private static ScheduleSlot RowOf(PlannedSlot slot, ScheduleSave save) => new()
    {
        Vault = save.Vault,
        PbiId = slot.PbiId,
        TaskId = slot.TaskId,
        Stage = slot.Stage,
        Kind = slot.Kind,
        StartsAt = slot.StartsAt,
        EndsAt = slot.EndsAt,
        BoundStartsAt = slot.BoundStartsAt,
        BoundEndsAt = slot.BoundEndsAt,
        Locked = slot.Locked,
        SavedAt = save.SavedAt,
    };
}
