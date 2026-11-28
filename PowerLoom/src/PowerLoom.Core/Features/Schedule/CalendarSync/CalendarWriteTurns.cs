using System.Collections.Concurrent;

namespace PowerLoom.Features.Schedule.CalendarSync;

// Writes to one vault's calendar take turns: two at once would both add the same event, or leave the older schedule shown.
// One API process writes the calendars.
public sealed class CalendarWriteTurns
{
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _turns = new();

    public async Task RunAsync(string vault, Func<Task> write, CancellationToken cancellation)
    {
        var turn = _turns.GetOrAdd(vault, _ => new SemaphoreSlim(1, 1));

        await turn.WaitAsync(cancellation);

        try
        {
            await write();
        }
        finally
        {
            turn.Release();
        }
    }
}
