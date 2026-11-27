using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using DevSecrets.DevHub.Models;
using Microsoft.Extensions.Options;

namespace DevSecrets.DevHub.AppHosts;

// One AppHost folder per project: Aspire runs an AppHost project once per machine, so projects that run side by side
// need their own copy at their own path, with their own dashboard ports.
public sealed class AppHostFolder(IOptions<DevHubOptions> options)
{
    public const string ProjectFileName = "DevHub.AppHost.csproj";

    private const string SourceFolder = "DevHub.AppHost";
    private const string SettingsFile = "aspire.config.json";

    // The AppHost's source relies on these from the DevHub tool folder above it.
    private static readonly string[] SharedFiles = ["Directory.Build.props", "Directory.Packages.props", "nuget.config"];

    private static readonly string[] BuildFolders = ["bin", "obj"];

    public string RootOf(string projectKey) => Path.Combine(Root, projectKey);

    public string ProjectFileOf(string projectKey) => Path.Combine(RootOf(projectKey), ProjectFileName);

    // Brings the project's copy up to date with the source; its build output stays.
    public string Prepare(string projectKey)
    {
        var source = Path.Combine(options.Value.ScriptsDir, SourceFolder);
        var target = RootOf(projectKey);

        Directory.CreateDirectory(target);
        RemoveSources(target);
        CopySources(source, target);
        CopyShared(target);
        WriteLaunchSettings(target);

        return ProjectFileOf(projectKey);
    }

    private string Root => options.Value.AppHostsDir is { Length: > 0 } dir
        ? dir
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DevHub", "apphosts");

    // A file deleted from the source must not stay in the copy and be compiled.
    private static void RemoveSources(string target)
    {
        foreach (var file in SourcesOf(target).ToArray())
            File.Delete(file);
    }

    private static void CopySources(string source, string target)
    {
        foreach (var file in SourcesOf(source))
            Copy(file, Path.Combine(target, Path.GetRelativePath(source, file)));
    }

    private static IEnumerable<string> SourcesOf(string folder) =>
        Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories)
            .Where(file => !IsBuildOutput(Path.GetRelativePath(folder, file)) && IsSource(file));

    private static bool IsBuildOutput(string relativePath) =>
        BuildFolders.Contains(relativePath.Split(Path.DirectorySeparatorChar)[0], StringComparer.OrdinalIgnoreCase);

    private static bool IsSource(string file) =>
        Path.GetExtension(file) is ".cs" or ".csproj" || Path.GetFileName(file) == SettingsFile;

    private void CopyShared(string target)
    {
        foreach (var name in SharedFiles)
            Copy(Path.Combine(options.Value.ScriptsDir, name), Path.Combine(target, name));
    }

    private static void Copy(string from, string to)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        File.Copy(from, to, overwrite: true);
    }

    // The dashboard listens on the loopback address only; its login token stays in the CLI's output, which DevHub redacts.
    private static void WriteLaunchSettings(string target)
    {
        var ports = FreePorts(3);
        var settings = new
        {
            profiles = new
            {
                http = new
                {
                    commandName = "Project",
                    launchBrowser = false,
                    applicationUrl = $"http://127.0.0.1:{ports[0]}",
                    environmentVariables = new Dictionary<string, string>
                    {
                        ["ASPNETCORE_ENVIRONMENT"] = "Development",
                        ["DOTNET_ENVIRONMENT"] = "Development",
                        ["ASPIRE_ALLOW_UNSECURED_TRANSPORT"] = "true",
                        ["ASPIRE_DASHBOARD_OTLP_ENDPOINT_URL"] = $"http://127.0.0.1:{ports[1]}",
                        ["ASPIRE_RESOURCE_SERVICE_ENDPOINT_URL"] = $"http://127.0.0.1:{ports[2]}"
                    }
                }
            }
        };
        var folder = Path.Combine(target, "Properties");

        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, "launchSettings.json"), JsonSerializer.Serialize(settings, new JsonSerializerOptions { WriteIndented = true }));
    }

    // All held open until the last one is picked, so no port is handed out twice.
    private static int[] FreePorts(int count)
    {
        var listeners = Enumerable.Range(0, count).Select(_ => new TcpListener(IPAddress.Loopback, 0)).ToArray();

        try
        {
            return listeners.Select(PortOf).ToArray();
        }
        finally
        {
            Array.ForEach(listeners, listener => listener.Stop());
        }
    }

    private static int PortOf(TcpListener listener)
    {
        listener.Start();

        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
