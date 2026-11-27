using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.Stacks;

// Brings a project's AppHost to what its stack should run, in the background: the repos' folders, the AppHost start,
// the switch choices, the services in order and the wait until they are ready. A failed start leaves nothing running.
public sealed class StackLauncher(
    AppHostDriver driver,
    AppHostShutdown shutdown,
    RepoRoots roots,
    ResourceStarter starter,
    CheckoutCopies copies,
    IOptions<DevHubOptions> options,
    TimeProvider time,
    ILogger<StackLauncher> logger
)
{
    public async Task LaunchAsync(ProjectStack stack, LaunchPlan plan, CancellationToken cancellationToken)
    {
        try
        {
            await RunAsync(stack, plan, cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // A stop owns the stack now.
        }
        catch (Exception e)
        {
            logger.LogError(e, "Starting the stack of {Project} failed", stack.Key);
            await FailAsync(stack, e.Message);
        }
    }

    // Stops the AppHost (when one runs) and brings up a new one for `desired`. Answers why that failed, or null.
    public async Task<string?> RelaunchAsync(
        ProjectStack stack,
        StackManifest manifest,
        DesiredStack desired,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent = default
    )
    {
        if (!await shutdown.StopAsync(stack, cancellationToken))
            return "The running AppHost did not stop.";

        return await BringUpAsync(stack, manifest, desired, cancellationToken, alreadySpent);
    }

    // A failed start stops everything it started.
    public async Task RollBackAsync(ProjectStack stack, string failure)
    {
        stack.Tracker.AppendOutput(failure);

        if (!await shutdown.StopAsync(stack, CancellationToken.None))
            return;

        stack.Desired.Delete();
        copies.PurgeExcept(stack, []);
    }

    private async Task RunAsync(ProjectStack stack, LaunchPlan plan, CancellationToken cancellationToken)
    {
        var began = time.GetUtcNow();
        var resolved = await roots.ResolveAsync(stack, plan.Manifest, plan.Desired, plan.Sources, cancellationToken);

        if (!resolved.IsSuccess)
        {
            await RefuseAsync(stack, plan, resolved.Error!);

            return;
        }

        // The worktrees and checkout copies count inside the start timeout.
        var spent = time.GetUtcNow() - began;
        var failure = plan.Replaces is null
            ? await BringUpAsync(stack, plan.Manifest, resolved.Value!, cancellationToken, spent)
            : await RelaunchAsync(stack, plan.Manifest, resolved.Value!, cancellationToken, spent);

        if (failure is not null)
        {
            await FailAsync(stack, failure);

            return;
        }

        stack.Tracker.AppendOutput("The stack is ready.");
        stack.Tracker.CompleteStart(0);
    }

    // The folders are found before anything is stopped: a restart that can't find them leaves the running stack alone.
    private async Task RefuseAsync(ProjectStack stack, LaunchPlan plan, string failure)
    {
        if (plan.Replaces is null)
        {
            await FailAsync(stack, failure);

            return;
        }

        // The copies made for the refused restart go; the running stack's stay.
        copies.PurgeExcept(stack, stack.Desired.Load()?.Repos.Values.ToArray() ?? []);
        stack.Tracker.AppendOutput($"{failure} The running stack is unchanged.");
        stack.Tracker.Settle(plan.Replaces with { ExitCode = 1 });
    }

    private async Task FailAsync(ProjectStack stack, string failure)
    {
        try
        {
            await RollBackAsync(stack, failure);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Cleaning up the failed start of {Project} failed", stack.Key);
        }
        finally
        {
            stack.Tracker.CompleteStart(1);
        }
    }

    private async Task<string?> BringUpAsync(
        ProjectStack stack,
        StackManifest manifest,
        DesiredStack desired,
        CancellationToken cancellationToken,
        TimeSpan alreadySpent
    )
    {
        StackFiles.ClearRun(stack);
        copies.PurgeExcept(stack, desired.Repos.Values);
        stack.Desired.Save(desired);

        return await starter.BusyPortsAsync(manifest, desired.Resources, cancellationToken)
            ?? await StartAppHostAsync(stack, manifest, desired, cancellationToken)
            ?? await starter.RestoreSwitchesAsync(stack, manifest, desired, cancellationToken)
            ?? await starter.StartAndWaitAsync(stack, manifest, desired.Resources, cancellationToken, alreadySpent);
    }

    private async Task<string?> StartAppHostAsync(ProjectStack stack, StackManifest manifest, DesiredStack desired, CancellationToken cancellationToken)
    {
        await StackFiles.WriteConfigAsync(stack, manifest, desired, cancellationToken);
        stack.Tracker.AppendOutput($"Starting the AppHost of {stack.Key}");

        var environment = AppHostEnvironment.For(stack.Project, desired, options.Value, StackFiles.ConfigPath(stack));
        stack.StartUnconfirmed = true;

        var result = await driver.StartAsync(stack.Key, environment, cancellationToken);

        // A successful start's output carries the dashboard's login URL: none of it is passed on.
        if (result.Succeeded)
        {
            stack.StartUnconfirmed = false;

            return null;
        }

        foreach (var line in CliRedactor.Tail(result))
            stack.Tracker.AppendOutput(line);

        return "The AppHost did not start.";
    }
}
