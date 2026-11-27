using System.Diagnostics;
using DevSecrets.DevHub.Models;

namespace DevSecrets.DevHub.Checkouts;

// Copies the files of a checkout, uncommitted and ignored ones included, within the limits. Left out: git's own entries,
// links (they may lead anywhere), what a build brings back by itself (outputs, caches, installed dependencies) and
// other repositories (a nested worktree or clone); a folder with tracked files is never left out. A file that can't be
// read is skipped. `trackedFolders` are relative paths with '/'.
public sealed class CheckoutFiles(string source, string target, IReadOnlySet<string> trackedFolders, CopyLimits limits)
{
    private const string GitEntry = ".git";

    // Windows: the file is open elsewhere, or a range of it is locked.
    private const int SharingViolation = unchecked((int)0x80070020);
    private const int LockViolation = unchecked((int)0x80070021);

    private static readonly HashSet<string> BuildFolders = new(
        ["bin", "obj", "node_modules", "vendor", "packages", "dist", "artifacts", ".venv", ".angular", ".next", ".vs", "TestResults"],
        StringComparer.OrdinalIgnoreCase);

    private static readonly EnumerationOptions IncludeHidden = new() { AttributesToSkip = 0, IgnoreInaccessible = false };

    private readonly CopyReport _report = new();
    private readonly Stopwatch _elapsed = new();

    public CopyReport Copy(CancellationToken cancellationToken)
    {
        var pending = new Stack<DirectoryInfo>([new DirectoryInfo(source)]);

        _elapsed.Start();

        while (pending.Count > 0 && _report.CappedBy is null)
            CopyFolder(pending.Pop(), pending, cancellationToken);

        return _report;
    }

    private void CopyFolder(DirectoryInfo folder, Stack<DirectoryInfo> pending, CancellationToken cancellationToken)
    {
        var destination = Path.Combine(target, Path.GetRelativePath(source, folder.FullName));
        var entries = folder.EnumerateFileSystemInfos("*", IncludeHidden).Where(entry => entry.Name != GitEntry).ToList();

        Directory.CreateDirectory(destination);
        _report.Links.AddRange(entries.Where(IsLink).Select(Relative));
        Queue(entries.OfType<DirectoryInfo>().Where(child => !IsLink(child)), pending);
        CopyFiles(entries.OfType<FileInfo>().Where(file => !IsLink(file)), destination, cancellationToken);
    }

    private void Queue(IEnumerable<DirectoryInfo> folders, Stack<DirectoryInfo> pending)
    {
        foreach (var folder in folders)
            QueueOrLeaveOut(folder, pending);
    }

    private void QueueOrLeaveOut(DirectoryInfo folder, Stack<DirectoryInfo> pending)
    {
        if (IsTaken(folder))
        {
            pending.Push(folder);

            return;
        }

        _report.LeftOutFolders[folder.Name] = _report.LeftOutFolders.GetValueOrDefault(folder.Name) + 1;
    }

    private bool IsTaken(DirectoryInfo folder) =>
        trackedFolders.Contains(Relative(folder)) || (!BuildFolders.Contains(folder.Name) && !Path.Exists(Path.Combine(folder.FullName, GitEntry)));

    private void CopyFiles(IEnumerable<FileInfo> files, string destination, CancellationToken cancellationToken)
    {
        using var pending = files.GetEnumerator();

        while (_report.CappedBy is null && pending.MoveNext())
        {
            cancellationToken.ThrowIfCancellationRequested();
            CopyWithinLimits(pending.Current, destination);
        }
    }

    private void CopyWithinLimits(FileInfo file, string destination)
    {
        _report.CappedBy = limits.PassedBy(_report.Files + 1, _report.Bytes + file.Length, _elapsed.Elapsed);

        if (_report.CappedBy is null)
            CopyFile(file, destination);
    }

    private void CopyFile(FileInfo file, string destination)
    {
        try
        {
            file.CopyTo(Path.Combine(destination, file.Name), overwrite: true);
            _report.Files++;
            _report.Bytes += file.Length;
        }
        catch (Exception e) when (IsUnreadable(e))
        {
            _report.Unreadable.Add(Relative(file));
        }
    }

    // Any other failure (a full disk) ends the copy.
    private static bool IsUnreadable(Exception e) =>
        e is UnauthorizedAccessException || (e is IOException && e.HResult is SharingViolation or LockViolation);

    private static bool IsLink(FileSystemInfo entry) => entry.LinkTarget is not null;

    private string Relative(FileSystemInfo entry) => Path.GetRelativePath(source, entry.FullName).Replace('\\', '/');
}
