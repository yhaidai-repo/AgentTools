using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.AppHosts;

// The Aspire CLI calls on one project's AppHost.
public sealed class AppHostDriver(IAspireCli cli, AppHostFolder folder, IOptions<DevHubOptions> options, ILogger<AppHostDriver> logger)
{
    private static readonly TimeSpan QueryTimeout = TimeSpan.FromSeconds(60);
    private static readonly Dictionary<string, string> NoEnvironment = [];

    public async Task<bool> IsRunningAsync(string project, CancellationToken cancellationToken)
    {
        var running = await ListRunningAsync(cancellationToken);

        return RunningAppHosts.Contain(running, folder.RootOf(project));
    }

    // The dashboard's login link with its token: for DevHub's own page only, never in a status or the CLI output.
    public async Task<string?> DashboardUrlAsync(string project, CancellationToken cancellationToken)
    {
        var running = await ListRunningAsync(cancellationToken);

        return RunningAppHosts.DashboardOf(running, folder.RootOf(project));
    }

    public Task<CliResult> StartAsync(string project, IReadOnlyDictionary<string, string> environment, CancellationToken cancellationToken)
    {
        var projectFile = folder.Prepare(project);

        return cli.RunAsync(["start", "--apphost", projectFile, "--format", "Json", "--non-interactive", "--nologo"], environment, StartTimeout, cancellationToken);
    }

    public Task<CliResult> StopAsync(string project, CancellationToken cancellationToken) =>
        RunAsync(["stop", "--apphost", folder.ProjectFileOf(project)], StartTimeout, cancellationToken);

    // An AppHost that is not answering yet (or any more) has no resources to tell.
    public async Task<IReadOnlyList<ResourceState>> DescribeAsync(string project, CancellationToken cancellationToken)
    {
        var result = await RunAsync(["describe", "--apphost", folder.ProjectFileOf(project), "--format", "Json"], QueryTimeout, cancellationToken);

        if (!result.Succeeded)
        {
            logger.LogWarning("aspire describe of {Project} failed: {Output}", project, string.Join(' ', CliRedactor.Tail(result)));

            return [];
        }

        return DescribeParser.Parse(result.Output);
    }

    // The names are the manifest's own or checked by the caller: they pass through a .cmd shim.
    public Task<CliResult> CommandAsync(string project, string resource, string command, CancellationToken cancellationToken, params string[] commandArguments) =>
        RunAsync(["resource", resource, command, .. commandArguments, "--apphost", folder.ProjectFileOf(project)], StartTimeout, cancellationToken);

    public async Task<IReadOnlyList<LogLine>> LogsAsync(string project, string resource, int tail, CancellationToken cancellationToken)
    {
        var result = await RunAsync(["logs", resource, "--tail", $"{tail}", "--format", "Json", "--apphost", folder.ProjectFileOf(project)], QueryTimeout, cancellationToken);

        return result.Succeeded ? LogParser.Parse(result.Output) : [];
    }

    private async Task<string> ListRunningAsync(CancellationToken cancellationToken)
    {
        var result = await RunAsync(["ps", "--format", "Json"], QueryTimeout, cancellationToken);

        if (!result.Succeeded)
        {
            throw new AspireCliException($"aspire ps failed: {string.Join(Environment.NewLine, CliRedactor.Tail(result))}");
        }

        return result.Output;
    }

    private TimeSpan StartTimeout => TimeSpan.FromSeconds(options.Value.StartTimeoutSeconds);

    private Task<CliResult> RunAsync(IEnumerable<string> arguments, TimeSpan timeout, CancellationToken cancellationToken) =>
        cli.RunAsync([.. arguments, "--non-interactive", "--nologo"], NoEnvironment, timeout, cancellationToken);
}
