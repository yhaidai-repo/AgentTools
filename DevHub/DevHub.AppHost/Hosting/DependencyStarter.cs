using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hosting;

// Every resource is started by hand, and a resource waits for what it depends on. Starting a resource would then wait
// for ever on a dependency nobody started, so a waiting resource starts the dependencies that are not running.
internal sealed class DependencyStarter(
    ResourceNotificationService notifications,
    ResourceCommandService commands,
    DistributedApplicationModel model,
    IReadOnlyDictionary<string, string[]> dependencies,
    ILogger<DependencyStarter> log) : BackgroundService
{
    private static readonly HashSet<string> NotRunning =
    [
        KnownResourceStates.NotStarted,
        KnownResourceStates.Exited,
        KnownResourceStates.Finished,
        KnownResourceStates.FailedToStart,
    ];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var change in notifications.WatchAsync(stoppingToken))
        {
            if (change.Snapshot.State?.Text == KnownResourceStates.Waiting && dependencies.TryGetValue(change.Resource.Name, out var needed))
            {
                await StartStopped(change.Resource.Name, needed, stoppingToken);
            }
        }
    }

    private async Task StartStopped(string waiting, IEnumerable<string> needed, CancellationToken cancellationToken)
    {
        foreach (var name in StoppedAmong(needed, StateOf))
        {
            log.LogInformation("{Resource} waits for {Dependency}: starting it", waiting, name);

            var result = await commands.ExecuteCommandAsync(model.Resources.Single(resource => resource.Name == name), KnownResourceCommands.StartCommand, cancellationToken);

            if (!result.Success)
            {
                log.LogWarning("Could not start {Dependency}: {Message}", name, result.Message);
            }
        }
    }

    // The dependencies that are not running, by the state each one is in now (none known: not listed).
    public static IEnumerable<string> StoppedAmong(IEnumerable<string> needed, Func<string, string?> stateOf) =>
        needed.Where(name => stateOf(name) is { } state && NotRunning.Contains(state));

    private string? StateOf(string name) =>
        notifications.TryGetCurrentState(name, out var current) ? current.Snapshot.State?.Text : null;
}
