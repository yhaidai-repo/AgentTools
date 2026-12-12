using System.Collections.Concurrent;

namespace PowerLoom.Features.Flows.Engine;

// What the flow ticker remembers in memory: when each running execution was last advanced, and in which minute each agent was last
// dispatched by a tick. A tick advances an execution only when one of its items changed since its last advance (or the advance is
// ForcedAfter old, or this process never advanced it), and dispatches an agent once a minute however many executions ask for it. After
// a restart nothing is known, so every running execution is advanced once.
public sealed class FlowTickLog(TimeProvider time)
{
    public static readonly TimeSpan ForcedAfter = TimeSpan.FromMinutes(10);

    // An item's updated_at is read from the clock before its transaction commits, so a change made this long before an advance began
    // may have been committed after the advance read the items.
    private static readonly TimeSpan CommitMargin = TimeSpan.FromSeconds(30);

    private readonly ConcurrentDictionary<string, DateTime> _advanced = new();
    private readonly Dictionary<string, long> _dispatchedMinutes = [];

    public DateTime Now => time.GetUtcNow().UtcDateTime;

    public DateTime? LastAdvanced(string executionId) => _advanced.TryGetValue(executionId, out var advanced) ? advanced : null;

    // The moment the advance began, not ended: an item that changed while it ran counts as changed after it.
    public void Advanced(string executionId, DateTime beganAt)
    {
        _advanced.AddOrUpdate(executionId, beganAt, (_, last) => last > beganAt ? last : beganAt);
    }

    public void Forget(string executionId)
    {
        _advanced.TryRemove(executionId, out _);
    }

    public bool IsDue(string executionId, DateTime? lastItemChange)
    {
        var last = LastAdvanced(executionId);

        if (last is null)
            return true;

        return lastItemChange > last - CommitMargin || Now - last >= ForcedAfter;
    }

    // False when a tick already dispatched the agent in this minute: one dispatch walks all of the agent's open tasks.
    public bool TryDispatch(string agentId)
    {
        var minute = time.GetUtcNow().UtcTicks / TimeSpan.TicksPerMinute;

        lock (_dispatchedMinutes)
        {
            if (_dispatchedMinutes.TryGetValue(agentId, out var last) && last == minute)
                return false;

            _dispatchedMinutes[agentId] = minute;

            return true;
        }
    }
}
