using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Models;
using DevSecrets.DevHub.Stacks;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub;

// A project's stack as a whole: start, status, logs and stop. One stack per project, with its owner and time limit.
public sealed class StackService(
    StackRegistry stacks,
    StackRequestValidator validator,
    CheckoutValidator checkoutValidator,
    CheckoutCopies copies,
    AppHostDriver driver,
    StackLauncher launcher,
    AppHostShutdown shutdown,
    StackStatusReader statuses,
    StackLogs logs,
    IOptions<DevHubOptions> options,
    TimeProvider time
)
{
    private const string AlreadyRunning = "A local stack is running. Stop it first (DELETE /stack).";

    public async Task<HubResult> StartAsync(StartStackRequest request, CancellationToken cancellationToken)
    {
        var found = stacks.Find(request.Project);

        if (!found.IsSuccess)
            return found.ToResult();

        var stack = found.Value!;

        await stack.Gate.WaitAsync(cancellationToken);

        try
        {
            return await StartGatedAsync(stack, request, cancellationToken);
        }
        finally
        {
            stack.Gate.Release();
        }
    }

    public HubResult<IReadOnlyList<ServiceInfo>> GetServices(string? project)
    {
        if (string.IsNullOrWhiteSpace(project) && !options.Value.HasProject)
            return HubResult<IReadOnlyList<ServiceInfo>>.Ok([]);

        var found = stacks.Find(project);

        if (!found.IsSuccess)
            return HubResult<IReadOnlyList<ServiceInfo>>.From(found.ToResult());

        return HubResult<IReadOnlyList<ServiceInfo>>.Ok(found.Value!.Catalog.GetServices());
    }

    // The projects DevHub has a stack for.
    public IReadOnlyList<StackSummary> GetSummaries() =>
        stacks.All
            .Where(stack => stack.Tracker.HasOperation())
            .Select(stack => new StackSummary(stack.Key, stack.Tracker.Current.Phase, stack.Tracker.Current.Owner, stack.Tracker.Current.ExpiresAt))
            .ToList();

    public async Task<HubResult<StackDashboard>> GetDashboardAsync(string? project, CancellationToken cancellationToken)
    {
        var found = stacks.Find(project);

        if (!found.IsSuccess)
        {
            return HubResult<StackDashboard>.From(found.ToResult());
        }

        var key = found.Value!.Key;
        var url = await driver.DashboardUrlAsync(key, cancellationToken);

        if (url is null)
        {
            return HubResult<StackDashboard>.From(HubResult.Conflict($"aspire ps shows no dashboard for {key}. Stop the stack and start it again."));
        }

        return HubResult<StackDashboard>.Ok(new StackDashboard(url));
    }

    public async Task<HubResult<StackStatus>> GetStatusAsync(string? project, CancellationToken cancellationToken)
    {
        var found = stacks.Find(project);

        if (!found.IsSuccess)
            return HubResult<StackStatus>.From(found.ToResult());

        var state = found.Value!.Desired.Read();

        if (!state.IsSuccess)
            return HubResult<StackStatus>.From(state.ToResult());

        return HubResult<StackStatus>.Ok(await statuses.ReadAsync(found.Value!, cancellationToken));
    }

    public async Task<HubResult<StackLog>> ReadLogAsync(string? project, string service, bool errorLog, int lines, CancellationToken cancellationToken)
    {
        var found = stacks.Find(project);

        if (!found.IsSuccess)
            return HubResult<StackLog>.From(found.ToResult());

        return await logs.ReadAsync(found.Value!, service, errorLog, lines, cancellationToken);
    }

    public async Task<HubResult<StackStopped>> StopAsync(string? project, string? owner, CancellationToken cancellationToken)
    {
        var found = stacks.Find(project);

        if (!found.IsSuccess)
            return HubResult<StackStopped>.From(found.ToResult());

        var stack = found.Value!;

        await stack.Gate.WaitAsync(cancellationToken);

        try
        {
            return await StopOwnedGatedAsync(stack, owner, cancellationToken);
        }
        finally
        {
            stack.Gate.Release();
        }
    }

    public async Task<IReadOnlyList<string>> StopAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        await stack.Gate.WaitAsync(cancellationToken);

        try
        {
            return await StopGatedAsync(stack, cancellationToken);
        }
        finally
        {
            stack.Gate.Release();
        }
    }

    private async Task<HubResult> StartGatedAsync(ProjectStack stack, StartStackRequest request, CancellationToken cancellationToken)
    {
        var state = stack.Desired.Read();

        if (!state.IsSuccess)
            return state.ToResult();

        var manifest = StackManifestReader.Read(stack);
        var invalid = validator.Refusal(manifest, request);

        if (invalid is not null)
            return invalid;

        var sources = ResolveSources(stack, request);

        if (!sources.IsSuccess)
            return sources.ToResult();

        var checkouts = await checkoutValidator.ValidateAsync(stack, request, cancellationToken);

        if (!checkouts.IsSuccess)
            return checkouts.ToResult();

        // From here the request names its checkouts by repo key and real folder.
        request = request with { Checkouts = checkouts.Value };

        var isRunning = await driver.IsRunningAsync(stack.Key, cancellationToken);
        var previous = isRunning ? RestartableBy(stack, request) : null;

        if (isRunning && previous is null)
            return HubResult.Conflict(AlreadyRunning);

        return Launch(stack, manifest, request, previous, sources.Value!);
    }

    private HubResult Launch(ProjectStack stack, StackManifest manifest, StartStackRequest request, DesiredStack? previous, IReadOnlyList<ImportedSource> sources)
    {
        var now = time.GetUtcNow();
        var expires = now.AddMinutes(ResolveTtl(request.TtlMinutes));
        var desired = StackPlanner.Plan(manifest, request, previous) with { Owner = request.Owner, StartedAt = now, ExpiresAt = expires };
        var operation = new StackOperation(StackPhase.Starting, desired.Requested, desired.Branch, now, expires, null, request.Owner);

        if (!stack.Tracker.TryBegin(operation, out var replaced))
            return HubResult.Conflict("A stack is starting or stopping.");

        var plan = new LaunchPlan(manifest, desired, sources, previous is null ? null : replaced);

        stack.RunInBackground(token => launcher.LaunchAsync(stack, plan, token));

        return HubResult.Accepted();
    }

    // The owner of a ready stack may move it: a start on another branch, profile, commit or configuration restarts the
    // AppHost there. What the running stack should run, when this request is such a move.
    private static DesiredStack? RestartableBy(ProjectStack stack, StartStackRequest request)
    {
        var current = stack.Tracker.Current;

        if (current.Phase != StackPhase.Ready || request.Owner is null || current.Owner != request.Owner)
            return null;

        var desired = stack.Desired.Load();

        return desired is not null && StackPlanner.IsAnotherPlace(desired, request) ? desired : null;
    }

    // Asked under the gate: a start that came first has made the stack someone's.
    private async Task<HubResult<StackStopped>> StopOwnedGatedAsync(ProjectStack stack, string? owner, CancellationToken cancellationToken)
    {
        if (!stack.Tracker.IsStoppableBy(owner))
            return HubResult<StackStopped>.From(HubResult.Conflict($"The stack belongs to {stack.Tracker.Current.Owner}; only its owner stops it."));

        return HubResult<StackStopped>.Ok(new StackStopped(await StopGatedAsync(stack, cancellationToken)));
    }

    private async Task<IReadOnlyList<string>> StopGatedAsync(ProjectStack stack, CancellationToken cancellationToken)
    {
        stack.Tracker.BeginStop();
        await stack.CancelWorkAsync();

        var isStopped = false;

        try
        {
            isStopped = await shutdown.StopAsync(stack, cancellationToken);
        }
        finally
        {
            // Whatever the stop does, DevHub must not stay in "Stopping".
            stack.Tracker.Reset();
        }

        if (isStopped)
            Forget(stack);

        stack.Imported.PurgeAfterStop(isStopped ? 0 : 1, !isStopped);

        return stack.Tracker.Output;
    }

    private void Forget(ProjectStack stack)
    {
        stack.Desired.Delete();
        StackFiles.ClearIdentities(stack);
        copies.PurgeExcept(stack, []);
    }

    private int ResolveTtl(int? requested) =>
        Math.Clamp(requested ?? options.Value.DefaultTtlMinutes, 1, options.Value.MaxTtlMinutes);

    // Every source must have been imported (POST /repos/import) and is still there.
    private static HubResult<IReadOnlyList<ImportedSource>> ResolveSources(ProjectStack stack, StartStackRequest request)
    {
        var found = new List<ImportedSource>();

        foreach (var source in request.Sources ?? [])
        {
            var import = stack.Imported.Find(source);

            if (import is null)
                return HubResult<IReadOnlyList<ImportedSource>>.From(HubResult.Invalid($"Source {source.Repo}@{source.Sha} is not imported: call POST /repos/import first."));

            found.Add(import);
        }

        return HubResult<IReadOnlyList<ImportedSource>>.Ok(found);
    }
}
