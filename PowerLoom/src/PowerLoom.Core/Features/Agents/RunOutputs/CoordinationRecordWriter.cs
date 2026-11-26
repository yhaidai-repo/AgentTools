using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Agents.RunOutputs;

// A coordination record is kept with the task of the run that writes it, so a run changes its own task's record and no other. The
// task's row stays locked until the step commits: records written at the same moment all land. It adds no line to the run's
// outputs, which a resumed run would read as output saved without a commit.
public static class CoordinationRecordWriter
{
    public static async Task<Outcome<AppliedOutput>> ChangeAsync(OutputContext context, Func<CoordinationRecord, Outcome<CoordinationRecord>> change, CancellationToken cancellation)
    {
        var task = await LockRunTaskAsync(context, cancellation);

        if (task is null)
            return Outcome<AppliedOutput>.Failure(Problem.Invalid($"RUN-{context.RunId} works on no task, so there is nothing to keep a record with."));

        var changed = change(CoordinationData.Of(task.Data));

        if (!changed.Ok)
            return Outcome<AppliedOutput>.Failure(changed.Problem);

        task.Data = CoordinationData.With(task.Data, changed.Value);
        await context.Db.SaveChangesAsync(cancellation);

        return Outcome<AppliedOutput>.Success(AppliedOutput.Of(null));
    }

    private static async Task<LocalItem?> LockRunTaskAsync(OutputContext context, CancellationToken cancellation)
    {
        var taskId = await context.Db.AgentRuns.AsNoTracking().Where(run => run.Id == context.RunId).Select(run => run.ItemId).SingleOrDefaultAsync(cancellation);

        return taskId is null ? null : await TaskLocks.LockAsync(context.Db, taskId, cancellation);
    }
}
