using System.Diagnostics;
using Microsoft.Extensions.Logging;

namespace DevHub.AppHost.Hosting;

// "dotnet run" builds by itself, but several resources starting together build shared libraries at the same time and
// collide on their output files. One build at a time first (a step of StartPlan); the build inside "dotnet run" is then up to date.
internal static class DotnetBuildStep
{
    private const int LastErrorLines = 30;

    private static readonly SemaphoreSlim OneBuild = new(1, 1);

    public static async Task BuildAsync(string project, ILogger log, CancellationToken cancellationToken)
    {
        await OneBuild.WaitAsync(cancellationToken);

        try
        {
            log.LogInformation("Building {Project}", project);

            await RunBuildAsync(project, log, cancellationToken);
        }
        finally
        {
            OneBuild.Release();
        }
    }

    private static async Task RunBuildAsync(string project, ILogger log, CancellationToken cancellationToken)
    {
        var info = new ProcessStartInfo("dotnet", ["build", project, "-nologo", "-v", "q", "-clp:ErrorsOnly"])
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };

        using var process = Process.Start(info) ?? throw new InvalidOperationException("dotnet did not start.");

        var output = await Task.WhenAll(process.StandardOutput.ReadToEndAsync(cancellationToken), process.StandardError.ReadToEndAsync(cancellationToken));

        await process.WaitForExitAsync(cancellationToken);

        if (process.ExitCode != 0)
        {
            var lines = string.Concat(output).Split('\n').TakeLast(LastErrorLines);

            log.LogError("{Output}", string.Join('\n', lines));

            throw new InvalidOperationException($"Build failed: {project}");
        }
    }
}
