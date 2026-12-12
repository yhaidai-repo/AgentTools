using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.HumanSteps;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using Wolverine;

namespace PowerLoom.Features.Tasks;

// After a PBI's repos, skills or work branch were saved, by a person, the Coordinator or a tool: the person's tasks that asked for exactly
// that close themselves (SatisfiedHumanTasks), and what waited on them goes on (KI-061).
public static class SatisfiedTasks
{
    public static async Task CloseMetAsync(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, int adoId, CancellationToken cancellation)
    {
        var closed = await SatisfiedHumanTasks.CloseMetAsync(db, adoId, cancellation);

        foreach (var task in closed)
        {
            await AfterCloseAsync(db, bus, flows, task, cancellation);
        }
    }

    // A repo question answered with repos is a save of the PBI's repos too.
    public static Task AfterItemClosedAsync(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, LocalItem item, CancellationToken cancellation)
    {
        var savedRepos = item.PbiId is not null && item.Status == ItemStatus.Answered && RepoConfirmation.IsRepoQuestion(item);

        return savedRepos ? CloseMetAsync(db, bus, flows, item.PbiId!.Value, cancellation) : Task.CompletedTask;
    }

    private static async Task AfterCloseAsync(PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, LocalItem task, CancellationToken cancellation)
    {
        await AccessAnchors.AfterCloseAsync(db, task, ItemStatus.Done, cancellation);
        await PbiChanges.PublishItemAsync(db, bus, task.PbiId, task.Id, SatisfiedHumanTasks.Actor, cancellation);
        await flows.AdvanceForTaskAsync(task, cancellation);
    }
}
