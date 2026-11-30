using PowerLoom.Infrastructure.Scheduling;

namespace PowerLoom.Api.Tests.Probes;

// The catch-up lines a test sets: none until it does, so the other tests see no extra messages.
public sealed class CatchUpProbeCronSource : ICronSource
{
    public IReadOnlyList<CronEntry> Entries { get; set; } = [];

    public Task<IReadOnlyList<CronEntry>> EntriesAsync(CancellationToken cancellation) => Task.FromResult(Entries);
}
