namespace PowerLoom.Features.Flows.Models;

// What a start over runs the flow for (internal: not part of the API): the target (a PBI; for a task, its copy is in `Origin`),
// and the pull request event whose fresh review task the run creates (the new execution records no event of its own).
public sealed record StartOverRun(FlowTargetInput Target, TriggeredRun? PullRequest, StartedOver Origin);
