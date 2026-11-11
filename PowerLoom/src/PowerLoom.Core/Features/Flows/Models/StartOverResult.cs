using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Models;

// A start over that went through (internal: not part of the API): the new execution, and what could not be done after the
// commit (a runner that did not stop a running step), which the answer reports instead of failing.
public sealed record StartOverResult(FlowExecution Execution, IReadOnlyList<string> Warnings);
