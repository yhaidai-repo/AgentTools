using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Docs.CodeRules;

// What every change of a code rules note needs around its text edit: the vault is active and mounted, the notes are locked (the lock
// every writer of a note takes), and a note is written back only when its text changed.
public sealed class CodeRuleNoteStore(VaultFiles files, PowerLoomDbContext db, TimeProvider clock)
{
    public string Today() => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime).ToString("yyyy-MM-dd");

    public async Task<Problem?> NotReadyAsync(string vault, CancellationToken cancellation)
    {
        if (!await db.VaultExistsAsync(vault, cancellation))
            return Problem.NotFound($"{vault} isn't an active vault.");

        return files.FolderExists(vault) ? null : Problem.Conflict(VaultFiles.NotMountedMessage(vault));
    }

    // In the order given, so two changes that lock the same notes never wait on each other.
    public async Task<Outcome<HeldNotes>> LockAsync(string vault, IEnumerable<string> paths, CancellationToken cancellation)
    {
        var held = new HeldNotes();

        foreach (var path in paths)
        {
            files.EnsureFolderOf(vault, path);

            var entered = await files.LockAsync(vault, path, cancellation);

            if (entered is null)
            {
                held.Dispose();

                return Outcome<HeldNotes>.Failure(Problem.Conflict($"{path} is being written by another process: try again in a moment."));
            }

            held.Add(entered);
        }

        return Outcome<HeldNotes>.Success(held);
    }

    // A rule that an active global rule already says (same instruction and applies-to) is refused, naming that rule: a global rule is never repeated in a repo's note.
    public async Task<Problem?> RepeatedGlobalRuleAsync(string vault, string title, string appliesTo, CancellationToken cancellation)
    {
        var global = await files.ReadTextAsync(vault, CodeRulePaths.Of(CodeRuleRender.GlobalScope, null), cancellation);
        var same = global is null ? null : CodeRuleNotes.ActiveSame(CodeRuleParser.Parse(global), title, appliesTo);

        return same is null ? null : Problem.Conflict($"{same.Id} already says this for every repo (\"{same.Title}\", applies to {same.AppliesTo}): a global rule is never repeated in a repo's note. Update {same.Id} if it needs a change, or word this rule so it holds for this repo only.");
    }

    public Task<string?> ReadAsync(string vault, string path, CancellationToken cancellation) => files.ReadTextAsync(vault, path, cancellation);

    public async Task WriteChangedAsync(string vault, string path, string? before, string after, CancellationToken cancellation)
    {
        if (before is null || after.TrimEnd() != before.TrimEnd())
            await files.WriteTextAsync(vault, path, after, cancellation);
    }
}
