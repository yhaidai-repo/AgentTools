using Microsoft.Extensions.Logging;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// The report desk task of a report the author decided on: closed, so it neither runs nor waits for anyone. A running one is
// left to finish its run, which closes it.
public sealed class ReportDeskTasks(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, ILogger<ReportDeskTasks> logger)
{
    private const string Actor = "human";

    private static readonly ItemStatus[] Waiting = [ItemStatus.Open, ItemStatus.Blocked];

    // The decision is already saved, so a failed close is logged and never fails it; the task then stays for a person to close.
    public async Task CloseAsync(string? taskId, ItemStatus status)
    {
        if (taskId is null)
            return;

        try
        {
            await CloseAndAdvanceAsync(taskId, status);
        }
        catch (Exception error)
        {
            logger.LogError(error, "problem report task {Task}: closing it as {Status} failed", taskId, status);
        }
    }

    // No request token: a caller who leaves must not leave the task open.
    private async Task CloseAndAdvanceAsync(string taskId, ItemStatus status)
    {
        var closed = await CloseWaitingAsync(taskId, status);

        if (closed is null)
            return;

        await PbiChanges.PublishItemAsync(db, bus, closed.PbiId, closed.Id, Actor, CancellationToken.None);
        await flows.AdvanceForTaskAsync(closed, CancellationToken.None);
    }

    // Under the task's row lock, so a run claiming it at the same moment and this close don't overwrite each other.
    private async Task<LocalItem?> CloseWaitingAsync(string taskId, ItemStatus status)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();

        var task = await TaskLocks.LockAsync(db, taskId, CancellationToken.None);

        if (task is null || !Waiting.Contains(task.Status))
            return null;

        await ItemStatusChange.SetAsync(db, task, status, Actor, null, CancellationToken.None);
        await transaction.CommitAsync();

        return task;
    }
}
