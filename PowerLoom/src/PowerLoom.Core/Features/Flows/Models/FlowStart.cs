using PowerLoom.Contracts;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Features.Flows.Models;

// A start's answer; Refusal is set when the guard refused it, so a trigger can tell a busy target from any other problem.
public sealed record FlowStart(Outcome<FlowExecution> Outcome, FlowTargetRefusal? Refusal = null)
{
    public static FlowStart Failed(Problem problem) => new(Outcome<FlowExecution>.Failure(problem));

    public static FlowStart Refused(FlowTargetRefusal refusal) => new(Outcome<FlowExecution>.Failure(refusal.Problem), refusal);
}
