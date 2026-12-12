using PowerLoom.Infrastructure.Messaging;
using Wolverine;
using Wolverine.Runtime.Handlers;

namespace PowerLoom.Features.Flows.Engine;

// The ticker's catch-all for a running execution (a close the runner writes straight to the database leaves no hook
// behind): one advance, for each running execution FlowCronSource finds due.
public sealed record AdvanceFlowExecution(string ExecutionId);

public static class AdvanceFlowExecutionHandler
{
    public static void Configure(HandlerChain chain)
    {
        chain.DropFailedRuns();
    }

    public static Task Handle(AdvanceFlowExecution message, FlowAdvancer advancer, CancellationToken cancellation) => advancer.AdvanceAsync(message.ExecutionId, cancellation, fromTick: true);
}
