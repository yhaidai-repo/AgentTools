namespace PowerLoom.Features.Flows.Coordinator.Models;

// One open item of the execution as its Coordinator is shown it: `RaisedBy` is the task that raised it (a blocked task: itself), and
// `PersonOnly` why no agent can act on it, or null when the Coordinator may resolve it.
public sealed record CoordinatorOpenItem(string Id, string Kind, string Title, string Status, string RaisedBy, string? PersonOnly);
