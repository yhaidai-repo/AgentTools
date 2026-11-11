using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Features.Flows;

// An execution's status changes as status_history rows (kind flow-execution), added to the caller's next save: a start (no
// earlier status), a re-run, a cancel and the engine's finish.
public static class FlowExecutionHistory
{
    public const string HumanActor = "human";

    public static void Add(PowerLoomDbContext db, string executionId, string? from, string to, string actor)
    {
        db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.FlowExecution, EntityId = executionId, FromStatus = from, ToStatus = to, Actor = actor });
    }
}
