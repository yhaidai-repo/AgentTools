using DevSecrets.DevHub.AppHosts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Stacks;

// A service's log: from the AppHost while it runs, else from the file saved as the stack stopped.
public sealed class StackLogs(AppHostDriver driver)
{
    private const int MaxLogLines = 2000;

    public async Task<HubResult<StackLog>> ReadAsync(ProjectStack stack, string service, bool errorLog, int lines, CancellationToken cancellationToken)
    {
        // Only a manifest's own resource name reaches the file path and the CLI.
        if (!StackManifestReader.Read(stack).Resources.ContainsKey(service))
            return NotFound(service, errorLog);

        var state = stack.Desired.Read();

        if (!state.IsSuccess)
            return HubResult<StackLog>.From(state.ToResult());

        var count = Math.Clamp(lines, 1, MaxLogLines);
        var isLive = state.Value?.Resources.Contains(service) == true && await driver.IsRunningAsync(stack.Key, cancellationToken);
        var log = isLive
            ? await ReadLiveAsync(stack, service, errorLog, count, cancellationToken)
            : ReadSaved(PathOf(stack, service, errorLog), count);

        return log is null ? NotFound(service, errorLog) : HubResult<StackLog>.Ok(new StackLog(service, log));
    }

    public async Task SaveAsync(ProjectStack stack, IEnumerable<string> resources, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(stack.Project.StackDir);

        foreach (var resource in resources)
            await SaveOneAsync(stack, resource, cancellationToken);
    }

    private async Task SaveOneAsync(ProjectStack stack, string resource, CancellationToken cancellationToken)
    {
        var log = await driver.LogsAsync(stack.Key, resource, MaxLogLines, cancellationToken);

        await File.WriteAllLinesAsync(PathOf(stack, resource, false), log.Select(line => line.Text), cancellationToken);
        await File.WriteAllLinesAsync(PathOf(stack, resource, true), log.Where(line => line.IsError).Select(line => line.Text), cancellationToken);
    }

    // The errors are picked out of the same tail: the CLI can't ask for them alone.
    private async Task<string[]> ReadLiveAsync(ProjectStack stack, string service, bool errorLog, int lines, CancellationToken cancellationToken)
    {
        var log = await driver.LogsAsync(stack.Key, service, errorLog ? MaxLogLines : lines, cancellationToken);

        return log.Where(line => !errorLog || line.IsError).Select(line => line.Text).TakeLast(lines).ToArray();
    }

    private static string[]? ReadSaved(string path, int lines) => File.Exists(path) ? File.ReadAllLines(path).TakeLast(lines).ToArray() : null;

    private static string PathOf(ProjectStack stack, string service, bool errorLog) =>
        Path.Combine(stack.Project.StackDir, $"{service}{(errorLog ? ".err" : "")}.log");

    private static HubResult<StackLog> NotFound(string service, bool errorLog) =>
        HubResult<StackLog>.From(HubResult.NotFound($"No {(errorLog ? "error " : "")}log for '{service}' in the current stack."));
}
