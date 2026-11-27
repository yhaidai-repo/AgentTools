using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Ends a project's AppHost: its services first (so their after-stop hooks run and their logs can still be read), then
// the AppHost, which takes the containers with it, and then whatever still runs from the AppHost's folder.
public sealed class AppHostShutdown(
    AppHostDriver driver,
    AppHostFolder folder,
    IAppHostProcesses processes,
    ResourceWaiter waiter,
    ResourceStarter starter,
    StackLogs logs,
    WorkerConfigRestore workers
)
{
    // False when the AppHost still runs afterwards.
    public async Task<bool> StopAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        var attempt = await IsListedAsync(stack, cancellationToken) ? await StopRunningAsync(stack, cancellationToken) : null;
        var isStopped = await EndLeftoversAsync(stack, cancellationToken);

        Report(stack, attempt, isStopped);

        if (!isStopped)
            return false;

        stack.StartUnconfirmed = false;
        await workers.RestoreLeftoversAsync(stack, cancellationToken);

        return true;
    }

    private Task<bool> IsListedAsync(ProjectStack stack, CancellationToken cancellationToken) =>
        stack.StartUnconfirmed ? waiter.UntilListedAsync(stack.Key, cancellationToken) : driver.IsRunningAsync(stack.Key, cancellationToken);

    private async Task<CliResult> StopRunningAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        await StopServicesAsync(stack, cancellationToken);

        return await driver.StopAsync(stack.Key, cancellationToken);
    }

    private async Task<bool> EndLeftoversAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        var sweep = processes.EndUnder(folder.RootOf(stack.Key));

        if (sweep.Found > 0)
            stack.Tracker.AppendOutput($"Ended {sweep.Found - sweep.Surviving} of {sweep.Found} process(es) still running from the AppHost's folder.");

        return sweep.Surviving == 0 && !await driver.IsRunningAsync(stack.Key, cancellationToken);
    }

    private static void Report(ProjectStack stack, CliResult? attempt, bool isStopped)
    {
        if (isStopped)
        {
            if (attempt is not null)
                stack.Tracker.AppendOutput("Stopped the AppHost.");

            return;
        }

        stack.Tracker.AppendOutput("The AppHost did not stop:");

        foreach (var line in attempt is null ? [] : CliRedactor.Tail(attempt))
            stack.Tracker.AppendOutput(line);
    }

    private async Task StopServicesAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        var wanted = stack.Desired.Load()?.Resources ?? [];
        var states = await driver.DescribeAsync(stack.Key, cancellationToken);
        var started = states.Where(state => wanted.Contains(state.Name) && ResourceStates.IsStarted(state)).ToArray();

        // Dependents first: the reverse of the start order.
        foreach (var state in started.Where(state => !ResourceStates.IsDead(state)).OrderByDescending(state => Array.IndexOf(wanted, state.Name)))
            await StopServiceAsync(stack, state.Name, cancellationToken);

        await logs.SaveAsync(stack, started.Select(state => state.Name), cancellationToken);
    }

    // A service that will not stop alone goes with the AppHost.
    private async Task StopServiceAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var failure = await starter.CommandAsync(stack, resource, "stop", cancellationToken);

        stack.Tracker.AppendOutput(failure ?? $"Stopped {resource}");
    }
}
