using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Infrastructure.Backlog.Moving.Models;

// What the plan is made from, as the database holds it for one vault. The entities carry only the columns the plan reads:
// results (id, run, task, PBI), uploads (id, name, item, PBI, stored path).
public sealed record BacklogMoveData(
    IReadOnlyList<PbiPlace> Pbis,
    IReadOnlyList<MoveItem> Items,
    IReadOnlyList<RunResult> Results,
    IReadOnlyList<Attachment> Attachments,
    IReadOnlyDictionary<string, string> FlowOfExecution);
