using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Models;

// A cancel that went through (internal: not part of the API): the cancelled execution, and what could not be done after the
// commit (a run that did not stop), which the answer reports instead of failing.
public sealed record CancelResult(FlowExecution Execution, IReadOnlyList<string> Warnings);
