using PowerLoom.Contracts;
using PowerLoom.Features.Vaults.Notes.Models;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Vaults.Notes;

// The runner's writes of vault notes (single write API, stage 3). Each change checks its path, then holds the note's lock file
// (`.<note>.lock`, the lock the registers' writers take) for the whole read, change and write. A change that is already made
// (a retried run) is answered `Changed` false and writes nothing. A file system that refuses a change is a conflict, not an error.
public sealed class VaultNotes(VaultFiles files, VaultNoteGuard guard, TrashFolder trash)
{
    // The folder the tech writer's drafts are in; the only notes the runner may delete for good.
    private const string DraftFolder = "draft/";

    // The whole note as given; the file is not rewritten when it already says that. `createOnly` refuses a note that says something else.
    public Task<Outcome<NoteChanged>> WriteAsync(string vault, string path, string content, bool createOnly, CancellationToken cancellation) =>
        ChangeAsync(vault, path, removes: false, checkedPath => WriteChangedAsync(vault, checkedPath, content, createOnly, cancellation), cancellation);

    public Task<Outcome<NoteChanged>> TrashAsync(string vault, string path, CancellationToken cancellation) =>
        ChangeAsync(vault, path, removes: true, checkedPath => Task.FromResult(TrashChanged(vault, checkedPath)), cancellation);

    // For good, a draft only; a note that is already gone is no error.
    public Task<Outcome<NoteChanged>> DeleteDraftAsync(string vault, string path, CancellationToken cancellation) =>
        ChangeAsync(vault, path, removes: true, checkedPath => Task.FromResult(DeleteChanged(vault, checkedPath)), cancellation);

    private async Task<Outcome<NoteChanged>> ChangeAsync(string vault, string requested, bool removes, Func<string, Task<Outcome<NoteChanged>>> change, CancellationToken cancellation)
    {
        var path = guard.Check(vault, requested);

        if (!path.Ok)
            return Outcome<NoteChanged>.Failure(path.Problem);

        if (!files.FolderExists(vault))
            return Outcome<NoteChanged>.Failure(Problem.Conflict(VaultFiles.NotMountedMessage(vault)));

        try
        {
            return await ChangeLockedAsync(vault, path.Value, removes, change, cancellation);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Outcome<NoteChanged>.Failure(Problem.Conflict($"{path.Value} can't be changed: the file system refused it."));
        }
    }

    // A removal of a note whose folder isn't there has nothing to lock, and must not make the folder.
    private async Task<Outcome<NoteChanged>> ChangeLockedAsync(string vault, string path, bool removes, Func<string, Task<Outcome<NoteChanged>>> change, CancellationToken cancellation)
    {
        if (removes && !files.FolderOfExists(vault, path))
            return await change(path);

        var held = await files.LockAllAsync(vault, [path], cancellation);

        if (!held.Ok)
            return Outcome<NoteChanged>.Failure(held.Problem);

        Outcome<NoteChanged> result;

        using (held.Value)
        {
            result = await change(path);
        }

        if (removes)
            files.DeleteLockFile(vault, path);

        return result;
    }

    private async Task<Outcome<NoteChanged>> WriteChangedAsync(string vault, string path, string content, bool createOnly, CancellationToken cancellation)
    {
        var existing = await files.ReadTextAsync(vault, path, cancellation);

        if (existing == content)
            return Changed(false);

        if (createOnly && existing is not null)
            return Outcome<NoteChanged>.Failure(Problem.Conflict($"{path} exists already with other text; nothing was overwritten."));

        await files.WriteTextAsync(vault, path, content, cancellation);

        return Changed(true);
    }

    private Outcome<NoteChanged> TrashChanged(string vault, string path)
    {
        var trashed = trash.Trash(vault, path);

        return trashed.Ok ? Changed(trashed.Value) : Outcome<NoteChanged>.Failure(trashed.Problem);
    }

    private Outcome<NoteChanged> DeleteChanged(string vault, string path)
    {
        if (!path.StartsWith(DraftFolder, StringComparison.OrdinalIgnoreCase))
            return Outcome<NoteChanged>.Failure(Problem.Invalid($"{path} isn't a draft: only notes in {DraftFolder} are deleted for good; trash the others."));

        if (!files.Exists(vault, path))
            return Changed(false);

        files.Delete(vault, path);

        return Changed(true);
    }

    private static Outcome<NoteChanged> Changed(bool changed) => Outcome<NoteChanged>.Success(new NoteChanged(changed));
}
