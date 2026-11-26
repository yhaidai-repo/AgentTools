using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Stacks;

// Waits, each time for a bounded time, for the AppHost's resources or for ports.
public sealed class ResourceWaiter(AppHostDriver driver, IPortProbe ports, IOptions<DevHubOptions> options, TimeProvider time)
{
    // The resources as last described: when `isDone` held for them, or when the time was up.
    public async Task<IReadOnlyList<ResourceState>> UntilAsync(
        string project,
        Func<IReadOnlyList<ResourceState>, bool> isDone,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent = default
    )
    {
        var deadline = time.GetUtcNow().AddSeconds(options.Value.StartTimeoutSeconds) - alreadySpent;
        IReadOnlyList<ResourceState> states;
        bool waiting;

        do
        {
            states = await driver.DescribeAsync(project, cancellationToken);
            waiting = !isDone(states) && time.GetUtcNow() < deadline;
            await PauseWhenAsync(waiting, cancellationToken);
        }
        while (waiting);

        return states;
    }

    // Whether the AppHost shows itself within the grace time: one started by a cancelled call may come up late.
    public async Task<bool> UntilListedAsync(string project, CancellationToken cancellationToken)
    {
        var deadline = time.GetUtcNow().AddSeconds(options.Value.AppHostGraceSeconds);
        bool isListed;
        bool waiting;

        do
        {
            isListed = await driver.IsRunningAsync(project, cancellationToken);
            waiting = !isListed && time.GetUtcNow() < deadline;
            await PauseWhenAsync(waiting, cancellationToken);
        }
        while (waiting);

        return isListed;
    }

    // The ports still in use after the time a stopped stack has to free them.
    public async Task<int[]> BusyPortsAsync(IReadOnlyCollection<int> wanted, CancellationToken cancellationToken)
    {
        var deadline = time.GetUtcNow().AddSeconds(options.Value.PortReleaseSeconds);
        int[] busy;
        bool waiting;

        do
        {
            busy = wanted.Where(ports.IsListening).ToArray();
            waiting = busy.Length > 0 && time.GetUtcNow() < deadline;
            await PauseWhenAsync(waiting, cancellationToken);
        }
        while (waiting);

        return busy;
    }

    private Task PauseWhenAsync(bool waiting, CancellationToken cancellationToken) =>
        waiting ? Task.Delay(TimeSpan.FromMilliseconds(options.Value.PollMilliseconds), time, cancellationToken) : Task.CompletedTask;
}
