using System.Diagnostics;
using DevHub.AppHost.Hosting;
using DevHub.AppHost.Models;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hooks;

// Runs one hook as a process. Its output goes to the resource's log; a failure or a timeout stops the start.
internal static class HookRunner
{
    public static Task RunAsync(ResourceContext context, HookReference reference, ILogger log, CancellationToken cancellationToken)
    {
        var definition = context.Host.Project.Hooks[reference.Name];

        if (!definition.OncePerRepo)
        {
            return ExecuteAsync(context, reference, definition, log, cancellationToken);
        }

        var key = $"{reference.Name}|{Path.GetFullPath(context.BaseDirectory).TrimEnd(Path.DirectorySeparatorChar).ToLowerInvariant()}";

        return context.Host.HookGate.RunOnceAsync(key, () => ExecuteAsync(context, reference, definition, log, cancellationToken));
    }

    private static async Task ExecuteAsync(ResourceContext context, HookReference reference, HookDefinition definition, ILogger log, CancellationToken cancellationToken)
    {
        var tokens = HookTokens.For(context, reference);

        using var process = Start(context, definition, tokens);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

        timeout.CancelAfter(TimeSpan.FromSeconds(definition.TimeoutSeconds));

        var output = Task.WhenAll(CopyLines(process.StandardOutput, context, log, LogLevel.Information), CopyLines(process.StandardError, context, log, LogLevel.Warning));

        await WaitAsync(process, reference.Name, definition, timeout.Token);
        await output;

        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException($"Hook '{reference.Name}' of '{context.Name}' exited with code {process.ExitCode}.");
        }
    }

    private static Process Start(ResourceContext context, HookDefinition definition, IReadOnlyDictionary<string, string> tokens)
    {
        var info = new ProcessStartInfo(HookTokens.Expand(definition.Command, tokens))
        {
            WorkingDirectory = context.BaseDirectory,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };

        foreach (var argument in definition.Args)
        {
            info.ArgumentList.Add(HookTokens.Expand(argument, tokens));
        }

        AddEnvironment(info, context);

        return Process.Start(info) ?? throw new InvalidOperationException($"Hook command '{definition.Command}' did not start.");
    }

    private static void AddEnvironment(ProcessStartInfo info, ResourceContext context)
    {
        info.Environment["DEVHUB_RESOURCE"] = context.Name;
        info.Environment["DEVHUB_REPO_DIR"] = context.BaseDirectory;
        info.Environment["DEVHUB_ENVIRONMENT"] = context.Host.Loaded.Environment;
        info.Environment["DEVHUB_VALUES_DIR"] = context.Host.ValuesDirectory;
        info.Environment["DEVHUB_RESOURCE_CONFIG"] = context.Host.Configs.Json(context.Name);
    }

    private static async Task WaitAsync(Process process, string hook, HookDefinition definition, CancellationToken cancellationToken)
    {
        try
        {
            await process.WaitForExitAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);

            throw new TimeoutException($"Hook '{hook}' did not finish within {definition.TimeoutSeconds} seconds.");
        }
    }

    // An announced variable is logged by name only: its value may be a secret.
    private static async Task CopyLines(StreamReader reader, ResourceContext context, ILogger log, LogLevel level)
    {
        while (await reader.ReadLineAsync() is { } line)
        {
            var announced = context.Host.HookEnvironment.TryCollect(context.Name, line);

            log.Log(level, "{Line}", announced ? $"{HookEnvironment.Marker} {HookEnvironment.NameOf(line)} set" : line);
        }
    }
}
