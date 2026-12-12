using Wolverine.ErrorHandling;
using Wolverine.Runtime.Handlers;

namespace PowerLoom.Infrastructure.Messaging;

public static class ScheduledSyncFailures
{
    // The schedule runs a sync again on its next tick, so a failed run's message is dropped instead of kept as a dead letter.
    public static void DropFailedRuns(this HandlerChain chain)
    {
        chain.OnException<Exception>().Discard();
    }
}
