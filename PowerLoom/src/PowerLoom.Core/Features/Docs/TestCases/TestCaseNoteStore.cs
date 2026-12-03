using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Docs.TestCases.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;

namespace PowerLoom.Features.Docs.TestCases;

// The note store of a repo's test cases. Every change takes the repo's id lock first and reads all the repo's feature notes under it (ids are
// numbered across them), then locks the notes it changed and writes only those: a writer never waits on another that holds a note it needs.
public sealed class TestCaseNoteStore(VaultFiles files, PowerLoomDbContext db, TimeProvider clock) : DocsNoteStore(files, db, clock)
{
    public async Task<Outcome<T>> ChangeAsync<T>(string vault, string repo, Func<TestCaseNoteSet, Outcome<T>> change, CancellationToken cancellation)
        where T : notnull
    {
        var notReady = await NotReadyAsync(vault, cancellation);

        if (notReady is not null)
        {
            return Outcome<T>.Failure(notReady);
        }

        var key = await FolderKeyAsync(vault, repo, cancellation);
        var locked = await LockAsync(vault, [TestCasePaths.IdsLockOf(key)], cancellation);

        if (!locked.Ok)
        {
            return Outcome<T>.Failure(locked.Problem);
        }

        using var held = locked.Value;
        var set = new TestCaseNoteSet(key, await RepoNotesAsync(vault, key, cancellation));
        var changed = change(set);
        var failure = changed.Ok ? await WriteAsync(vault, set.Changes(), cancellation) : null;

        return failure is null ? changed : Outcome<T>.Failure(failure);
    }

    // The repo's test-case folder key from the catalogue; a repo that has none, or isn't in the catalogue, keeps its cases under its name.
    public async Task<string> FolderKeyAsync(string vault, string repo, CancellationToken cancellation)
    {
        var configured = await Db.Repos.AsNoTracking().Where(row => row.Vault == vault && row.Name == repo).Select(row => row.TestCasesFolder).FirstOrDefaultAsync(cancellation);

        return TestCasePaths.KeyOf(repo, configured);
    }

    public IReadOnlySet<string> ExistingNotes(string vault, IEnumerable<string> paths)
    {
        return paths.Where(TestCaseChecks.IsNotePath).Where(path => Files.Exists(vault, path)).ToHashSet(StringComparer.Ordinal);
    }

    private async Task<IReadOnlyDictionary<string, string>> RepoNotesAsync(string vault, string key, CancellationToken cancellation)
    {
        var folder = TestCasePaths.FolderOf(key);
        var notes = new Dictionary<string, string>(StringComparer.Ordinal);

        foreach (var path in Files.FilesIn(vault, folder).Where(TestCasePaths.IsNote).Select(name => $"{folder}/{name}"))
        {
            notes[path] = await ReadAsync(vault, path, cancellation) ?? "";
        }

        return notes;
    }

    private async Task<Problem?> WriteAsync(string vault, IReadOnlyList<NoteWrite> writes, CancellationToken cancellation)
    {
        var locked = await LockAsync(vault, writes.Select(write => write.Path), cancellation);

        if (!locked.Ok)
        {
            return locked.Problem;
        }

        using var held = locked.Value;

        foreach (var write in writes)
        {
            await WriteChangedAsync(vault, write.Path, write.Before, write.After, cancellation);
        }

        return null;
    }
}
