using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Docs;

// What every change of a register note the API writes (code rules, test cases) needs around its text edit: the vault is active and mounted,
// the notes are locked (the lock every writer of a note takes), and a note is written back only when its text changed.
public class DocsNoteStore(VaultFiles files, PowerLoomDbContext db, TimeProvider clock)
{
    protected VaultFiles Files { get; } = files;

    protected PowerLoomDbContext Db { get; } = db;

    public string Today() => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).ToString("yyyy-MM-dd");

    public async Task<Problem?> NotReadyAsync(string vault, CancellationToken cancellation)
    {
        if (!await Db.VaultExistsAsync(vault, cancellation))
        {
            return Problem.NotFound($"{vault} isn't an active vault.");
        }

        return Files.FolderExists(vault) ? null : Problem.Conflict(VaultFiles.NotMountedMessage(vault));
    }

    // In the order given, so two changes that lock the same notes never wait on each other.
    public Task<Outcome<HeldNotes>> LockAsync(string vault, IEnumerable<string> paths, CancellationToken cancellation) => Files.LockAllAsync(vault, paths, cancellation);

    public Task<string?> ReadAsync(string vault, string path, CancellationToken cancellation) => Files.ReadTextAsync(vault, path, cancellation);

    public async Task WriteChangedAsync(string vault, string path, string? before, string after, CancellationToken cancellation)
    {
        if (before is null || after.TrimEnd() != before.TrimEnd())
        {
            await Files.WriteTextAsync(vault, path, after, cancellation);
        }
    }
}
