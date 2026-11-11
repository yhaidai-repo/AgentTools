namespace PowerLoom.Features.Flows.Models;

// A new execution that starts another over (internal: not part of the API): the old one's id, which every such execution
// records, and for a task target the copy of its task.
public sealed record StartedOver(string FromExecutionId, TaskCopy? Copy);
