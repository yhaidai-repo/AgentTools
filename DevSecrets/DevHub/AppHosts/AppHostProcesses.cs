using System.ComponentModel;
using System.Diagnostics;
using DevSecrets.DevHub.Checkouts;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.AppHosts;

// A project's AppHost runs the program built in its own folder: what still runs from there after a stop is an AppHost
// the CLI no longer knows of (a start that was cancelled or timed out). Ending it makes Aspire clean its resources up.
public sealed class AppHostProcesses(ILogger<AppHostProcesses> logger) : IAppHostProcesses
{
    private static readonly TimeSpan ExitWait = TimeSpan.FromSeconds(10);

    public ProcessSweep EndUnder(string folder)
    {
        var root = Path.GetFullPath(folder);
        var found = Process.GetProcesses().Where(process => RunsFrom(process, root)).ToList();
        var surviving = found.Count(process => !TryEnd(process));

        return new ProcessSweep(found.Count, surviving);
    }

    // Another user's and the system's processes don't tell their program: none of them is an AppHost of DevHub's.
    private static bool RunsFrom(Process process, string root)
    {
        try
        {
            var program = process.MainModule?.FileName;

            return program is not null && RealPath.IsInside(Path.GetFullPath(program), root);
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or NotSupportedException)
        {
            return false;
        }
    }

    private bool TryEnd(Process process)
    {
        try
        {
            process.Kill(entireProcessTree: true);

            return process.WaitForExit(ExitWait);
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or AggregateException)
        {
            logger.LogWarning(e, "Could not end process {Process}", process.Id);

            return process.HasExited;
        }
    }
}
