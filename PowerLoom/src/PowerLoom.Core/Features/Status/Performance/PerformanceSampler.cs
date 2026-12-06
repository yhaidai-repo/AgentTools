using System.Diagnostics;

namespace PowerLoom.Features.Status.Performance;

public sealed class PerformanceSampler(PerformanceAccumulator accumulator, IServiceScopeFactory scopes, TimeProvider clock, ILogger<PerformanceSampler> logger) : BackgroundService
{
    private TimeSpan processorTime = TimeSpan.Zero;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), clock);
        do { await FlushAsync(stoppingToken); }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public async Task FlushAsync(CancellationToken cancellation)
    {
        try
        {
            using var process = Process.GetCurrentProcess();
            var samples = accumulator.Snapshot(process.WorkingSet64, CpuMsSinceLastFlush(process));
            using var scope = scopes.CreateScope();
            await scope.ServiceProvider.GetRequiredService<PerformanceStore>().SaveAsync(PerformanceServices.Api, samples, clock.GetUtcNow().UtcDateTime, cancellation);
            accumulator.Acknowledge(samples);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
            logger.LogWarning(error, "Could not save application performance samples; their absolute totals will be retried");
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        await FlushAsync(cancellationToken);
    }

    // The first flush counts the CPU the start used: it belongs to the API as much as any later minute.
    private double CpuMsSinceLastFlush(Process process)
    {
        var total = process.TotalProcessorTime;
        var used = (total - processorTime).TotalMilliseconds;

        processorTime = total;

        return used;
    }
}
