using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Flows;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Flows;

// A PBI or task holds one active execution at a time (FlowTargetGuard), so a test ends the executions it left running before the next
// test starts one on the same PBI.
internal static class FlowTestExecutions
{
    public static Task CancelActiveAsync(PowerLoomDbContext db)
    {
        return db.FlowExecutions.Where(execution => execution.Status == FlowStatuses.Running).ExecuteUpdateAsync(set => set.SetProperty(execution => execution.Status, FlowStatuses.Cancelled));
    }
}
