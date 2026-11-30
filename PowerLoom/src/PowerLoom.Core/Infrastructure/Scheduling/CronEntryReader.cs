namespace PowerLoom.Infrastructure.Scheduling;

// Every cron line of every source as the status page and its attention rules read them. A source that fails (a table missing)
// shows as no lines, as in the ticker.
public sealed class CronEntryReader(IEnumerable<ICronSource> sources)
{
    public async Task<List<CronEntry>> ReadAllAsync(CancellationToken cancellation)
    {
        var entries = new List<CronEntry>();

        foreach (var source in sources)
        {
            entries.AddRange(await EntriesOfAsync(source, cancellation));
        }

        return entries;
    }

    private static async Task<IReadOnlyList<CronEntry>> EntriesOfAsync(ICronSource source, CancellationToken cancellation)
    {
        try
        {
            return await source.EntriesAsync(cancellation);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            return [];
        }
    }
}
