using System.Collections.Concurrent;

namespace PowerLoom.AdoIntegration.Features.SyncPbis;

// When each Azure DevOps job of a vault last began. Ticks that queued up while a long run (or an outage) held the handler are all
// sent before the next run begins, so only the first of them runs and the rest are dropped.
public sealed class AdoRunLog(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, DateTimeOffset> _began = new();

    public bool TryBegin(string job, string vault, DateTimeOffset sentAt)
    {
        var key = $"{job}:{vault}";

        lock (_began)
        {
            if (_began.TryGetValue(key, out var began) && sentAt <= began)
                return false;

            _began[key] = time.GetUtcNow();

            return true;
        }
    }
}
