using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks.SetPriority.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Tasks.SetPriority;

// A running task takes a priority too: it only orders the dispatch, so no run reads it.
public static class TaskPrioritySetting
{
    public static async Task<Outcome<PrioritizedTask>> SaveAsync(PowerLoomDbContext db, string id, int? priority, CancellationToken cancellation)
    {
        var task = await db.LocalItems.SingleOrDefaultAsync(item => item.Id == id, cancellation);
        var problem = TaskPriorities.ProblemOf(priority) ?? TaskProblem(task, id);

        if (problem is not null)
            return Outcome<PrioritizedTask>.Failure(problem);

        task!.Priority = (short?)priority;
        await db.SaveChangesAsync(cancellation);

        return Outcome<PrioritizedTask>.Success(new PrioritizedTask(task.Id, task.PbiId, priority));
    }

    private static Problem? TaskProblem(LocalItem? task, string id)
    {
        if (task is null || !TaskRerun.IsAgentTask(task))
            return Problem.NotFound($"{id} isn't an agent task.");

        return FlowExecutionTasks.IsClosed(task.Status) ? Problem.Conflict($"{id} is closed: a priority is set on a task that is still to do.") : null;
    }
}
