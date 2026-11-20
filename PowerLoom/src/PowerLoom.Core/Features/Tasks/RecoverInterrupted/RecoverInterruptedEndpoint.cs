using Microsoft.AspNetCore.Http.HttpResults;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Tasks.RecoverInterrupted.Models;
using PowerLoom.Persistence;
using Wolverine.Http;

namespace PowerLoom.Features.Tasks.RecoverInterrupted;

// The agent-runner's start (single write API, stage 2): the runs it left running fail, their tasks go back to open. Repeating it
// finds nothing left to recover. The PBI's status follows from the runs' own end, as it did when the runner wrote these.
public static class RecoverInterruptedEndpoint
{
    [WolverinePost("/api/tasks/recover-interrupted")]
    public static async Task<Ok<RecoveredInterrupted>> Post(RecoverInterruptedRequest request, PowerLoomDbContext db, CancellationToken cancellation)
    {
        var recovered = await InterruptedRecovery.RecoverAsync(db, request.LiveTaskIds, cancellation);

        return TypedResults.Ok(new RecoveredInterrupted(recovered.FailedRunIds, recovered.Tasks.Select(task => task.Id).ToList()));
    }
}
