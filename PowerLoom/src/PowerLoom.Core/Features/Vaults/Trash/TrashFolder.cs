using PowerLoom.Contracts;
using PowerLoom.Features.Vaults.Trash.Models;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Vaults.Trash;

// A vault's `.trash/`: where the vault review moves removed notes (Obsidian's trash, restorable). Never emptied by itself.
public sealed class TrashFolder(VaultRoots roots)
{
    public const string FolderName = ".trash";

    // Every trashed file, newest first.
    public IReadOnlyList<TrashEntry> List(string vault)
    {
        var trash = TrashRoot(vault);

        if (!trash.Ok)
        {
            return [];
        }

        return FolderTree.ReadableFiles(trash.Value)
            .Select(file => ToEntry(trash.Value, file))
            .OrderByDescending(entry => entry.ModifiedAt)
            .ToList();
    }

    // Moves a note into the trash under its own path (a note trashed before is replaced). False when the note is gone and the trash
    // already holds it: a repeated call. A note that is in neither place is not found.
    public Outcome<bool> Trash(string vault, string path)
    {
        var relative = VaultPath.Parse(path);

        if (!relative.Ok)
            return Outcome<bool>.Failure(relative.Problem);

        var source = ContainedPath.Find(roots.RootOf(vault), relative.Value);

        if (!source.Ok)
        {
            return Outcome<bool>.Failure(source.Problem);
        }

        var target = InTrash(vault, relative.Value);

        if (!target.Ok)
        {
            return Outcome<bool>.Failure(target.Problem);
        }

        return MoveToTrash(vault, relative.Value, source.Value, target.Value);
    }

    // Puts a trashed file back where it was; refused when a note is there again, so nothing is overwritten.
    public Outcome<string> Restore(string vault, string path)
    {
        var parsed = TrashPath.Parse(path);

        if (!parsed.Ok)
            return parsed;

        var source = InTrash(vault, parsed.Value);

        if (!source.Ok)
        {
            return source;
        }

        var target = ContainedPath.Find(roots.RootOf(vault), parsed.Value);

        if (!target.Ok)
        {
            return target;
        }

        return MoveBack(vault, parsed.Value, source.Value, target.Value);
    }

    // Deletes for good; a file that is already gone is no error.
    public Outcome<string> Delete(string vault, string path)
    {
        var parsed = TrashPath.Parse(path);

        if (!parsed.Ok)
            return parsed;

        var file = InTrash(vault, parsed.Value);

        if (!file.Ok)
        {
            return file;
        }

        File.Delete(file.Value);

        return parsed;
    }

    private Outcome<string> TrashRoot(string vault) => ContainedPath.Find(roots.RootOf(vault), FolderName);

    private Outcome<string> InTrash(string vault, string relative)
    {
        var trash = TrashRoot(vault);

        return trash.Ok ? ContainedPath.Find(trash.Value, relative) : trash;
    }

    private Outcome<bool> MoveToTrash(string vault, string relative, string source, string target)
    {
        if (!File.Exists(source))
        {
            return File.Exists(target) ? Outcome<bool>.Success(false) : Outcome<bool>.Failure(Problem.NotFound($"{relative} isn't in the vault."));
        }

        Directory.CreateDirectory(Path.GetDirectoryName(target)!);

        var checkedTarget = InTrash(vault, relative);

        if (!checkedTarget.Ok)
        {
            return Outcome<bool>.Failure(checkedTarget.Problem);
        }

        File.Move(source, checkedTarget.Value, overwrite: true);
        TrashStamp.Touch(checkedTarget.Value);

        return Outcome<bool>.Success(true);
    }

    private Outcome<string> MoveBack(string vault, string relative, string source, string target)
    {
        var problem = RestoreProblem(relative, source, target);

        if (problem is not null)
        {
            return Outcome<string>.Failure(problem);
        }

        Directory.CreateDirectory(Path.GetDirectoryName(target)!);

        var checkedTarget = ContainedPath.Find(roots.RootOf(vault), relative);

        if (!checkedTarget.Ok)
        {
            return checkedTarget;
        }

        File.Move(source, checkedTarget.Value);

        return Outcome<string>.Success(relative);
    }

    private static Problem? RestoreProblem(string relative, string source, string target)
    {
        if (!File.Exists(source))
            return Problem.NotFound($"{relative} isn't in the trash.");

        if (File.Exists(target))
            return Problem.Conflict($"{relative} exists in the vault again; delete or move it first.");

        return null;
    }

    private static TrashEntry ToEntry(string root, string file)
    {
        var info = new FileInfo(file);

        return new TrashEntry(Path.GetRelativePath(root, file).Replace('\\', '/'), info.Length, info.LastWriteTimeUtc);
    }
}
