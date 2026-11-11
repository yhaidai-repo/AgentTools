namespace PowerLoom.Features.Flows.Engine;

// Why a loop ended (FlowLoopView.StopReason): its last task closed before the maximum round, or in it, where the deciding agent could
// only hand on or stop ("loop limit reached").
public static class FlowLoopStops
{
    public const string Exited = "exited";
    public const string LimitReached = "limit-reached";
}
