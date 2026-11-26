using Microsoft.Extensions.Options;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Vaults;
using System.Diagnostics;

namespace PowerLoom.Api.Tests.Vaults;

// Disposable vault and backlog folders next to an `outside` folder that no test may read or change through them. Folder
// links are junctions on Windows and symlinks elsewhere, like the TypeScript fixtures.
public sealed class LinkFixture : IDisposable
{
    public const string Vault = "linked";
    public const string Original = "synthetic original";

    private readonly string folder = Directory.CreateTempSubdirectory("vault-links-").FullName;

    public LinkFixture()
    {
        Directory.CreateDirectory(VaultRoot);
        Directory.CreateDirectory(BacklogRoot);
        Write(OutsideFile, Original);
        Roots = new VaultRoots(Options.Create(new VaultOptions { Root = Path.Combine(folder, "vaults") }));
        Files = new VaultFiles(Roots);

        // The guard is asked only when a backlog folder is missing, and the fixture makes it.
        Backlog = new BacklogFiles(Options.Create(new BacklogOptions { Root = Path.Combine(folder, "backlog") }), new BacklogRootGuard(null!));
    }

    public VaultRoots Roots { get; }

    public VaultFiles Files { get; }

    public BacklogFiles Backlog { get; }

    public string VaultRoot => Path.Combine(folder, "vaults", Vault);

    public string BacklogRoot => Path.Combine(folder, "backlog", Vault);

    public string Outside => Path.Combine(folder, "outside");

    public string OutsideFile => Path.Combine(Outside, "existing.md");

    public static string Write(string path, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);

        return path;
    }

    public static void LinkFolder(string link, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(link)!);

        if (!OperatingSystem.IsWindows())
        {
            Directory.CreateSymbolicLink(link, target);

            return;
        }

        // mklink reads a forward slash as the start of a switch.
        CreateJunction(Path.GetFullPath(link), Path.GetFullPath(target));
    }

    // False on a Windows account without the file symlink privilege.
    public static bool TryLinkFile(string link, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(link)!);

        try
        {
            File.CreateSymbolicLink(link, target);

            return true;
        }
        catch (Exception error) when (OperatingSystem.IsWindows() && error is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    // Nothing outside was changed, added or removed.
    public void AssertOutsideUntouched()
    {
        Assert.Equal([OutsideFile], Directory.GetFileSystemEntries(Outside));
        Assert.Equal(Original, File.ReadAllText(OutsideFile));
    }

    public void Dispose() => FolderTree.Delete(folder);

    private static void CreateJunction(string link, string target)
    {
        var start = new ProcessStartInfo("cmd.exe", ["/c", "mklink", "/J", link, target]) { RedirectStandardOutput = true, RedirectStandardError = true };
        using var process = Process.Start(start)!;

        process.WaitForExit();
        Assert.Equal(0, process.ExitCode);
    }
}
