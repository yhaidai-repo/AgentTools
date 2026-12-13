using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks;

// An answered or closed item is no reason to wait: every open task whose wait hold lists it loses it, and a hold left with no item
// goes. The dispatcher writes the current holds on its next pass of the task; the views read these meanwhile (KI-058). Only wait
// holds change (WaitHold): a failure, a limit, a gate or a deadlock hold stays, and a blocked task keeps its reason.
public static class ClosedItemHolds
{
    public static async Task ForgetAsync(PowerLoomDbContext db, string closedItemId, CancellationToken cancellation)
    {
        var holders = await OpenHoldersOfAsync(db, closedItemId, cancellation);

        foreach (var task in holders)
        {
            task.HeldBy = JsonSerializer.Serialize(ItemData.StringsOfList(task.HeldBy).Select(reason => WithoutItem(reason, closedItemId)).OfType<string>().ToList());
        }

        await db.SaveChangesAsync(cancellation);
    }

    private static Task<List<LocalItem>> OpenHoldersOfAsync(PowerLoomDbContext db, string closedItemId, CancellationToken cancellation)
    {
        var pattern = $"%{closedItemId}%";

        return db.LocalItems.FromSql($"select * from local_item where status = 'open' and held_by::text like {pattern}").ToListAsync(cancellation);
    }

    private static string? WithoutItem(string reason, string closedItemId)
    {
        var hold = WaitHold.Of(reason);

        return hold?.Ids.Contains(closedItemId) == true ? hold.Without(closedItemId) : reason;
    }
}
