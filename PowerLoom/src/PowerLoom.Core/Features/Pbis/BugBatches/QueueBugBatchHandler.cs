using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;

namespace PowerLoom.Features.Pbis.BugBatches;

// A sync's new bugs of one parent PBI are handed over as one new refinement task on the parent, listing and covering only them
// (user decision 2026-11-09; a later bug goes in a later group, never into an earlier task). The bugs are marked handed over in the
// same transaction that creates the task, so none is left without one, and a repeated message hands nothing over twice. They are
// prepared (note, status) once the task exists and follow its status; the parent's own status doesn't change (BugBatchTasks).
public static class QueueBugBatchHandler
{
    private const string Actor = "sync";
    private const int TitleMax = 120;

    public static async Task Handle(QueueBugBatch message, PowerLoomDbContext db, IMessageBus bus, ILogger<QueueBugBatch> logger, CancellationToken cancellation)
    {
        var bugs = (await Bugs.ToPrepareAsync(db, message.ParentId, cancellation)).Where(bug => message.BugIds.Contains(bug.AdoId)).ToList();

        if (bugs.Count == 0)
            return;

        var taskId = await QueueAsync(db, message, bugs, cancellation);

        foreach (var bug in bugs)
            await bus.PublishAsync(new PreparePbi(message.Vault, bug.AdoId, Actor, Mode: PrepareMode.Batched));

        await bus.PublishAsync(new PbiChanged(message.Vault, message.ParentId));
        logger.LogInformation("bug batch of PBI-{Parent}: {Count} bug(s) in {Task}", message.ParentId, bugs.Count, taskId);
    }

    private static async Task<string> QueueAsync(PowerLoomDbContext db, QueueBugBatch message, List<BugToPrepare> bugs, CancellationToken cancellation)
    {
        var stage = AgentStages.StageOfKind(ItemKinds.Refinement)!;
        var bugIds = bugs.Select(bug => bug.AdoId).ToList();
        var batch = new LocalItem
        {
            Id = await ItemIds.NextAsync(db, stage.Prefix, message.ParentId, cancellation),
            Kind = stage.Kind,
            PbiId = message.ParentId,
            Vault = message.Vault,
            Title = TitleOf(bugIds),
            Body = BugBatchText.Listing(bugs.Select(bug => (bug.AdoId, bug.Title, (string?)bug.Description))),
            Status = ItemStatus.Open,
            Assignee = AgentStages.AnyAgent,
            Data = BugBatchTasks.DataOf(bugIds),
            HeldBy = "[]",
        };

        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        db.LocalItems.Add(batch);
        await db.SaveChangesAsync(cancellation);
        await Bugs.MarkHandedOverAsync(db, bugs, batch.Id, cancellation);
        await transaction.CommitAsync(cancellation);

        return batch.Id;
    }

    private static string TitleOf(IEnumerable<int> bugIds)
    {
        var title = $"Refine bug(s) {string.Join(", ", bugIds)}";

        return title.Length <= TitleMax ? title : title[..TitleMax];
    }
}
