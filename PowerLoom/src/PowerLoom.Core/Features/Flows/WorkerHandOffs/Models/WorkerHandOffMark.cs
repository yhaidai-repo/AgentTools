using System.Text.Json;

namespace PowerLoom.Features.Flows.WorkerHandOffs.Models;

// What a hand-off question carries under `data.workerHandOff` (packages/core WorkerHandOffMark; the runner writes it): the execution it is
// for, the run that made the hand-off, the worker's node and the node it hands on to, and `Item`, the next node's task as that run would
// have written it (an ItemSpec). HandOffStarts checks all of it against what is stored before it starts anything.
public sealed record WorkerHandOffMark(string ExecutionId, long RunId, string FromNodeId, string ToNodeId, JsonElement Item);
