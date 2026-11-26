using System.Text.RegularExpressions;
using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// Start, stop, restart and switch one service of a running stack, in the background: the stack's phase is "starting"
// until the operation ends, and its exit code tells whether it worked.
public sealed partial class ServiceOperations(
    StackRegistry stacks,
    AppHostDriver driver,
    ServiceRuns runs,
    ILogger<ServiceOperations> logger
)
{
    public Task<HubResult> StartAsync(ServiceCall call, CancellationToken cancellationToken) =>
        OnServiceAsync(call, target => Task.FromResult(Accept(target, token => runs.StartAsync(target, token))), cancellationToken);

    public Task<HubResult> RestartAsync(ServiceCall call, CancellationToken cancellationToken) =>
        OnServiceAsync(call, target => Task.FromResult(Accept(target, token => runs.RestartAsync(target, token))), cancellationToken);

    public Task<HubResult> SwitchAsync(ServiceCall call, SwitchRequest request, CancellationToken cancellationToken)
    {
        // Both go to the CLI as arguments.
        if (!CommandName().IsMatch(request.Dependency ?? "") || !CommandName().IsMatch(request.Target ?? ""))
            return Task.FromResult(HubResult.Invalid("Pass the dependency to switch and the target to switch it to."));

        return OnServiceAsync(call, target => Task.FromResult(Accept(target, token => runs.SwitchAsync(target, request.Dependency!, request.Target!, token))), cancellationToken);
    }

    public Task<HubResult> StopAsync(ServiceCall call, CancellationToken cancellationToken) =>
        OnServiceAsync(call, target => Task.FromResult(Accept(target, token => runs.StopAsync(target, token))), cancellationToken);

    private async Task<HubResult> OnServiceAsync(ServiceCall call, Func<ServiceTarget, Task<HubResult>> action, CancellationToken cancellationToken)
    {
        var found = stacks.Find(call.Project);

        if (!found.IsSuccess)
            return found.ToResult();

        var stack = found.Value!;

        await stack.Gate.WaitAsync(cancellationToken);

        try
        {
            var target = await TargetAsync(stack, call, cancellationToken);

            return target.IsSuccess ? await action(target.Value!) : target.ToResult();
        }
        finally
        {
            stack.Gate.Release();
        }
    }

    private async Task<HubResult<ServiceTarget>> TargetAsync(ProjectStack stack, ServiceCall call, CancellationToken cancellationToken)
    {
        var manifest = StackManifestReader.Read(stack);

        if (!manifest.Resources.ContainsKey(call.Service))
            return Refuse(HubResult.NotFound($"Unknown service {call.Service}. GET /services lists them."));

        if (!stack.Tracker.IsStoppableBy(call.Owner))
            return Refuse(HubResult.Conflict($"The stack belongs to {stack.Tracker.Current.Owner}; only its owner changes it."));

        if (stack.Tracker.IsBusy())
            return Refuse(HubResult.Conflict("The stack is starting or stopping. Try again when it has settled."));

        var state = stack.Desired.Read();

        if (!state.IsSuccess)
            return Refuse(state.ToResult());

        var desired = state.Value;

        if (desired is null || !await driver.IsRunningAsync(stack.Key, cancellationToken))
            return Refuse(HubResult.Conflict($"No stack runs for {stack.Key}: start one first (POST /stack)."));

        return HubResult<ServiceTarget>.Ok(new ServiceTarget(stack, manifest, desired, call.Service));
    }

    private HubResult Accept(ServiceTarget target, Func<CancellationToken, Task<string?>> run)
    {
        if (!target.Stack.Tracker.TryBeginUpdate(out var before))
            return HubResult.Conflict("The stack is starting or stopping. Try again when it has settled.");

        target.Stack.RunInBackground(token => RunAsync(target.Stack, before, run, token));

        return HubResult.Accepted();
    }

    private async Task RunAsync(ProjectStack stack, StackOperation before, Func<CancellationToken, Task<string?>> run, CancellationToken cancellationToken)
    {
        string? failure;

        try
        {
            failure = await run(cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // A stop owns the stack now.
            return;
        }
        catch (Exception e)
        {
            logger.LogError(e, "A service operation on {Project} failed", stack.Key);
            failure = e.Message;
        }

        Settle(stack, before, failure);
    }

    private static void Settle(ProjectStack stack, StackOperation before, string? failure)
    {
        if (failure is not null)
            stack.Tracker.AppendOutput(failure);

        var desired = stack.Desired.Load();
        var exitCode = failure is null ? 0 : 1;

        // Without a desired state the operation lost the stack (a failed AppHost restart).
        stack.Tracker.Settle(desired is null
            ? before with { Phase = StackPhase.Failed, ExitCode = exitCode }
            : before with { Services = desired.Requested, ExitCode = exitCode });
    }

    private static HubResult<ServiceTarget> Refuse(HubResult failure) => HubResult<ServiceTarget>.From(failure);

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._-]*$")]
    private static partial Regex CommandName();
}
