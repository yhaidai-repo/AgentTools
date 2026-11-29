namespace PowerLoom.Features.Flows.Models;

// What a Cancel did to the runs of an execution that were still working (internal: not part of the API): the tasks whose runs the
// runner was told to stop, and what could not be done (a runner that did not answer, a run that kept going), which the answer
// reports instead of failing.
public sealed record StoppedRuns(IReadOnlyList<string> TaskIds, IReadOnlyList<string> Warnings);
