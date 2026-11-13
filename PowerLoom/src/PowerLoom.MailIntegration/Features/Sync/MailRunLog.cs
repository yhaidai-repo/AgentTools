using System.Collections.Concurrent;

namespace PowerLoom.MailIntegration.Features.Sync;

// When each vault's mail sync last began. A SyncMail message that was sent before that moment asks for nothing a run since hasn't done,
// so a pile of them (a slow run, a few Import nows) collapses into one run instead of waiting its turn in the queue.
public sealed class MailRunLog(TimeProvider time)
{
    private readonly ConcurrentDictionary<string, DateTimeOffset> _began = new();

    public bool TryBegin(string vault, DateTimeOffset sentAt)
    {
        lock (_began)
        {
            if (_began.TryGetValue(vault, out var began) && sentAt <= began)
                return false;

            _began[vault] = time.GetUtcNow();

            return true;
        }
    }
}
