namespace DevHub.AppHost.Tests.Support;

// The repository's DevHub folder: DevHub's ScriptsDir, with the AppHost's source and the real scripts.
internal static class ToolFolder
{
    public static string Path { get; } = Find(new DirectoryInfo(AppContext.BaseDirectory));

    private static string Find(DirectoryInfo folder) =>
        Directory.Exists(System.IO.Path.Combine(folder.FullName, "DevHub.AppHost"))
            ? folder.FullName
            : Find(folder.Parent ?? throw new InvalidOperationException("No DevHub tool folder above the test output."));
}
