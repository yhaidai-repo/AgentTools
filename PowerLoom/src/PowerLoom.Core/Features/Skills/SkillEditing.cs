using System.Security.Cryptography;
using System.Text;
using PowerLoom.Contracts;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Skills;

// Saves, creates and removes skills. A save or a removal is refused when the file changed since the caller read it
// (`expectedHash`), so nobody's edit is lost; the text it replaces is kept as a revision first (user decision 2026-10-01).
public sealed class SkillEditing(PowerLoomDbContext db, SkillFiles files, SkillFolders folders)
{
    public static string ContentHash(string content) => ContentHash(Encoding.UTF8.GetBytes(content));

    public static string ContentHash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    // True when the file changed.
    public async Task<Outcome<bool>> SaveAsync(string name, string content, string expectedHash, CancellationToken cancellation)
    {
        var current = await files.ReadAsync(name, cancellation);
        var problem = EditProblem(name, current, expectedHash);

        if (problem is not null)
            return Outcome<bool>.Failure(problem);

        if (current!.Content == content)
            return Outcome<bool>.Success(false);

        return await ReplaceAsync(current, content, cancellation);
    }

    public async Task<Outcome<bool>> CreateAsync(string name, string content, bool inUserFolder, CancellationToken cancellation)
    {
        var folder = inUserFolder ? await folders.UploadFolderAsync(cancellation) : null;

        if (inUserFolder && folder is null)
            return Outcome<bool>.Failure(Problem.Invalid("This install has no skills folder of yours (SKILLS_PATH in .env)."));

        var problem = await files.CreateAsync(name, content, folder, cancellation);

        return problem is null ? Outcome<bool>.Success(true) : Outcome<bool>.Failure(Problem.Invalid(problem));
    }

    // A skill PowerLoom ships comes back with the next upgrade, so only the others can be removed; the SKILL.md is kept
    // as a revision and the whole folder moves to its folder's trash.
    public async Task<Outcome<RemovedSkill>> RemoveAsync(string name, string expectedHash, CancellationToken cancellation)
    {
        var current = await files.ReadAsync(name, cancellation);
        var problem = EditProblem(name, current, expectedHash) ?? await ShippedProblemAsync(name, cancellation);

        if (problem is not null)
            return Outcome<RemovedSkill>.Failure(problem);

        await SkillRevisionLog.KeepAsync(db, current!, cancellation);

        return Outcome<RemovedSkill>.Success(new RemovedSkill(name, files.MoveToTrash(current!.Folder, name)));
    }

    private Problem? EditProblem(string name, SkillFile? current, string expectedHash)
    {
        if (current is null)
            return Problem.NotFound($"No skill named {name}.");

        if (!files.IsEditable(current.Folder))
            return Problem.Invalid($"{name} is in {current.Folder}, which PowerLoom only views; edit it where it lives.");

        return ContentHash(current.Content) == expectedHash ? null : Problem.Conflict("The skill changed since you opened it. Reload the page and apply your edit again.");
    }

    private async Task<Problem?> ShippedProblemAsync(string name, CancellationToken cancellation)
    {
        var shipped = await GlobalSettings.ReadAsync<ShippedSkillsSetting>(db, ShippedSkillsRefresher.SettingKey, cancellation);
        var isShipped = shipped?.Skills.ContainsKey(name) == true;

        return isShipped ? Problem.Invalid($"PowerLoom ships {name}; an upgrade would bring it back. Take it off the agents instead.") : null;
    }

    private async Task<Outcome<bool>> ReplaceAsync(SkillFile current, string content, CancellationToken cancellation)
    {
        var revision = await SkillRevisionLog.KeepAsync(db, current, cancellation);
        var problem = await files.WriteAsync(current, content, cancellation);

        if (problem is null)
            return Outcome<bool>.Success(true);

        db.SkillRevisions.Remove(revision);
        await db.SaveChangesAsync(cancellation);

        return Outcome<bool>.Failure(Problem.Invalid(problem));
    }
}
