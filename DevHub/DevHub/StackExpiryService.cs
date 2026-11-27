using DevSecrets.DevHub.Stacks;

namespace DevSecrets.DevHub;

// Stops a stack when its time is up, and every stack when DevHub shuts down: nobody would stop it otherwise.
public sealed class StackExpiryService(
    StackRegistry registry,
    StackService stacks,
    TimeProvider time,
    ILogger<StackExpiryService> logger
) : BackgroundService
{
    private static readonly TimeSpan CheckInterval = TimeSpan.FromSeconds(30);

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);

        var claimed = registry.All.Where(stack => stack.Tracker.HasOperation()).ToArray();

        // Side by side: one project's slow stop must not leave the others running when DevHub is closed.
        await Task.WhenAll(claimed.Select(stack => StopLoggedAsync(stack, "DevHub is stopping", CancellationToken.None)));
    }

    // One round of the check.
    public async Task StopExpiredAsync(CancellationToken cancellationToken)
    {
        var expired = registry.All.Where(stack => stack.Tracker.IsExpired(time.GetUtcNow())).ToArray();

        await Task.WhenAll(expired.Select(stack => StopLoggedAsync(stack, "Stack time is up", cancellationToken)));
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(CheckInterval, time);

        while (await timer.WaitForNextTickAsync(stoppingToken))
            await StopExpiredAsync(stoppingToken);
    }

    private async Task StopLoggedAsync(ProjectStack stack, string reason, CancellationToken cancellationToken)
    {
        logger.LogInformation("{Reason}: stopping the stack of {Project}", reason, stack.Key);

        try
        {
            await stacks.StopAsync(stack, cancellationToken);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogError(e, "Stopping the stack of {Project} failed", stack.Key);
        }
    }
}
