namespace DevHub.AppHost.Tests.Support;

// The repository's DevSecrets folder: DevHub's ScriptsDir, with the AppHost's source and the real scripts.
internal static class DevSecretsFolder
{
    public static string Path { get; } = Find(new DirectoryInfo(AppContext.BaseDirectory));

    private static string Find(DirectoryInfo folder) =>
        Directory.Exists(System.IO.Path.Combine(folder.FullName, "DevHub.AppHost"))
            ? folder.FullName
            : Find(folder.Parent ?? throw new InvalidOperationException("No DevSecrets folder above the test output."));
}
