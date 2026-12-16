using System.Collections.Concurrent;
using System.Diagnostics;
using OpenTelemetry;

namespace PowerLoom.Api.Tests.Telemetry;

// The spans the real tracer provider would export.
public sealed class CollectingActivityProcessor : BaseProcessor<Activity>
{
    public ConcurrentQueue<Activity> Exported { get; } = new();

    public override void OnEnd(Activity data)
    {
        if (data.Recorded)
            Exported.Enqueue(data);
    }
}
