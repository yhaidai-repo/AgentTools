namespace DevSecrets.DevHub.AppHosts;

// A process start finds only .exe files by name, and the CLI installed as a .NET global tool is a .cmd shim.
public static class AspireCliPath
{
    private static readonly string[] Extensions = OperatingSystem.IsWindows() ? [".exe", ".cmd", ".bat"] : [""];

    public static string Resolve(string configured)
    {
        if (Path.GetFileName(configured) != configured)
            return configured;

        return SearchFolders()
            .SelectMany(folder => Extensions.Select(extension => Path.Combine(folder, configured + extension)))
            .FirstOrDefault(File.Exists) ?? configured;
    }

    private static IEnumerable<string> SearchFolders()
    {
        var path = Environment.GetEnvironmentVariable("PATH") ?? "";
        var globalTools = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".dotnet", "tools");

        return path.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries).Append(globalTools);
    }
}
