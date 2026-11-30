using System.Text.Json;

namespace PowerLoom.Features.Flows.WorkerHandOffs.Models;

// What a hand-off question carries under `data.workerHandOff` (packages/core WorkerHandOffMark; the runner writes it): the execution it is
// for, the run that made the hand-off, and `Item`, the next node's task as that run would have written it (an ItemSpec).
public sealed record WorkerHandOffMark(string ExecutionId, long RunId, JsonElement Item);
