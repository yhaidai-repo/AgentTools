using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Flows.Mail;

// A New mail task whose intake refused the mail: the task is made as any other (the flow's execution needs its first task), carries the
// reason in its data, and is cancelled with it as soon as the run has claimed it, so no agent works on the mail and nothing is left
// waiting for a person. The cancelled task ends its execution as cancelled.
public static class MailTaskRefusals
{
    public const string DataKey = "intakeRefusal";

    public const string Actor = "flow";

    public static async Task CancelIfRefusedAsync(PowerLoomDbContext db, string taskId, CancellationToken cancellation)
    {
        var task = await db.LocalItems.SingleOrDefaultAsync(item => item.Id == taskId, cancellation);
        var reason = ItemData.StringOf(task?.Data, DataKey);

        if (task is null || string.IsNullOrEmpty(reason))
            return;

        task.Resolution = reason;
        await ItemStatusChange.SetAsync(db, task, ItemStatus.Cancelled, Actor, null, cancellation);
    }
}
