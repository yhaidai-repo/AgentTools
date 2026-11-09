using PowerLoom.Contracts;
using Wolverine.ErrorHandling;
using Wolverine.Runtime.Handlers;

namespace PowerLoom.Features.Flows;

// Wolverine handler of the events the syncs raise; the work is FlowTriggerRuns'. An exception is retried after 5 seconds, 30 seconds
// and 2 minutes (the event shows the error meanwhile, and the retry resumes it), then the message goes to the dead letters, where
// the pending sweep (PendingTriggerCronSource) and Replay find it again.
public static class FlowTriggerHandler
{
    public static void Configure(HandlerChain chain)
    {
        chain.OnException<Exception>().RetryWithCooldown(TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(30), TimeSpan.FromMinutes(2)).Then.MoveToErrorQueue();
    }

    public static Task Handle(SyncTriggerRaised message, FlowTriggerRuns runs, CancellationToken cancellation) => runs.HandleAsync(message, cancellation);
}
