using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Features.Updates;
using PowerLoom.Features.Updates.Models;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Features.Skills;

// Shipped skills run on the shipped text (release decision 2026-10-29). At start, each skill whose shipped text differs
// from the one the last start applied (or that has no record yet) is written into PowerLoom's own skills folder; an
// edited text it replaces is kept as a revision first, to restore from the skill's page. While the shipped text stays
// the same, an edit made on the Skills page stays what runs. One exception, the first start on skills shipped from git
// (IsFirstShippedFromGit) keeps a local edit.
public sealed class ShippedSkillsRefresher(PowerLoomDbContext db, SkillFiles files, IOptions<SkillsOptions> options, ReplacedEditsStore replacedEdits, ILogger<ShippedSkillsRefresher> logger)
{
    private const string KeptAsRevision = "saved as a revision";

    // The edits this refresh replaced, told to the user after it (Features/Updates/ReplacedEditsStore).
    private readonly List<ReplacedEdit> replaced = [];

    // Read by core's loadShippedSkill (SHIPPED_SKILLS_KEY) for the skill's page.
    public const string SettingKey = "skills:shipped";

    public async Task RefreshAsync(CancellationToken cancellation)
    {
        replaced.Clear();

        var shipped = await files.ShippedAsync(cancellation);
        var fromGit = files.ShipsFromGit();
        var setting = await GlobalSettings.ReadAsync<ShippedSkillsSetting>(db, SettingKey, cancellation) ?? new ShippedSkillsSetting([]);
        var changed = shipped.Where(skill => !IsApplied(setting, skill)).ToList();

        foreach (var skill in changed)
            setting.Skills[skill.Name] = await ApplyAsync(skill, setting.Skills.GetValueOrDefault(skill.Name), fromGit, cancellation);

        var movedAny = await MoveRenamedAsync(setting, shipped, cancellation);

        await TellReplacedAsync(cancellation);

        if (changed.Count == 0 && !movedAny)
            return;

        await GlobalSettings.SaveAsync(db, SettingKey, setting, cancellation);
    }

    // A skill an older start shipped under a name since changed leaves PowerLoom's folder and the record, so the Skills page
    // lists one skill; the text an edit changed in it stays as a revision of the skill that took its place.
    private async Task<bool> MoveRenamedAsync(ShippedSkillsSetting setting, IReadOnlyList<ShippedSkillFile> shipped, CancellationToken cancellation)
    {
        var movedAny = false;

        foreach (var (legacy, renamed) in RenamedSkills.Names)
            if (shipped.Any(skill => skill.Name == renamed))
                movedAny |= await MoveAsync(setting, legacy, renamed, cancellation);

        return movedAny;
    }

    private async Task<bool> MoveAsync(ShippedSkillsSetting setting, string legacy, string renamed, CancellationToken cancellation)
    {
        var current = await files.ReadOwnAsync(legacy, cancellation);
        var hadRecord = setting.Skills.Remove(legacy, out var record);
        var movedHistory = await db.SkillRevisions.Where(row => row.Name == legacy)
            .ExecuteUpdateAsync(update => update.SetProperty(row => row.Name, renamed), cancellation);

        if (current is null && !hadRecord)
            return movedHistory > 0;

        var isEdited = current is not null && record?.Hash != SkillEditing.ContentHash(current);

        if (isEdited)
        {
            await KeepEditAsync(renamed, current!, cancellation);
            replaced.Add(ReplacedSkill(renamed));
        }

        files.RemoveOwn(legacy);
        logger.LogInformation("skills: {Legacy} is now {Renamed}{Kept}", legacy, renamed, isEdited ? "; the edited text is kept as a revision of it" : "");

        return true;
    }

    private static bool IsApplied(ShippedSkillsSetting setting, ShippedSkillFile skill)
    {
        return setting.Skills.TryGetValue(skill.Name, out var record)
            && HasShippedText(record, skill)
            && skill.SupportingFiles.All(file => HasShippedFile(record, file));
    }

    private static bool HasShippedText(ShippedSkillRecord record, ShippedSkillFile skill)
    {
        return record.Hash == SkillEditing.ContentHash(skill.Content);
    }

    private static bool HasShippedFile(ShippedSkillRecord record, SkillPackageFile file)
    {
        return record.Files?.GetValueOrDefault(file.Path) == SkillEditing.ContentHash(file.Bytes);
    }

    // Only the text or file whose shipped version changed is written, so an edit of the others stays. A file the image no
    // longer ships is left on disk.
    private async Task<ShippedSkillRecord> ApplyAsync(ShippedSkillFile skill, ShippedSkillRecord? previous, bool fromGit, CancellationToken cancellation)
    {
        var isTextApplied = previous is not null && HasShippedText(previous, skill);
        var keepsEdits = IsFirstShippedFromGit(previous, fromGit);
        var record = isTextApplied ? previous! : await ApplyTextAsync(skill, previous, keepsEdits, cancellation);

        await WriteChangedFilesAsync(skill, previous, keepsEdits, cancellation);

        return record with { Files = FileHashes(skill), FromGit = fromGit };
    }

    // An image built from the skills folder shipped the edits present at its build, so the last start may have recorded an
    // edit's hash as shipped. On skills from git a folder text that differs from the shipped one is a local edit (an
    // unedited file follows the commit), so the first such start keeps it, whether or not the release changed the skill.
    private static bool IsFirstShippedFromGit(ShippedSkillRecord? previous, bool fromGit)
    {
        return fromGit && previous?.FromGit != true;
    }

    private async Task<ShippedSkillRecord> ApplyTextAsync(ShippedSkillFile skill, ShippedSkillRecord? previous, bool keepsEdits, CancellationToken cancellation)
    {
        var current = await files.ReadOwnAsync(skill.Name, cancellation);
        var record = new ShippedSkillRecord(SkillEditing.ContentHash(skill.Content), DateTime.UtcNow, null);

        if (current == skill.Content)
            return record;

        if (current is not null && keepsEdits)
            return await KeepLocalEditAsync(skill, record, cancellation);

        var revisionId = current is null ? (int?)null : await KeepEditAsync(skill.Name, current, cancellation);

        await files.WriteShippedAsync(skill.Name, skill.Content, cancellation);
        logger.LogInformation("skills: {Name} takes the shipped text{Kept}", skill.Name, revisionId is null ? "" : $"; the edited text is revision {revisionId}");

        if (revisionId is not null && IsEdited(current!, previous))
            replaced.Add(ReplacedSkill(skill.Name));

        return record with { ReplacedRevisionId = revisionId };
    }

    // The edit stays what runs; the shipped text is a revision to switch to on the skill's page.
    private async Task<ShippedSkillRecord> KeepLocalEditAsync(ShippedSkillFile skill, ShippedSkillRecord record, CancellationToken cancellation)
    {
        var revisionId = await KeepEditAsync(skill.Name, skill.Content, cancellation);

        logger.LogInformation("skills: {Name} keeps its local edit; the shipped text is revision {Revision}", skill.Name, revisionId);

        return record;
    }

    private async Task WriteChangedFilesAsync(ShippedSkillFile skill, ShippedSkillRecord? previous, bool keepsEdits, CancellationToken cancellation)
    {
        var changed = skill.SupportingFiles.Where(file => previous is null || !HasShippedFile(previous, file)).ToList();
        var edited = keepsEdits ? await LocallyEditedAsync(skill.Name, changed, cancellation) : [];
        var written = changed.Except(edited).ToList();

        foreach (var file in written)
            await files.WriteShippedFileAsync(skill.Name, file, cancellation);

        if (edited.Count > 0)
            logger.LogInformation("skills: {Name} keeps its local edits of {Files}", skill.Name, string.Join(", ", edited.Select(file => file.Path)));

        if (written.Count > 0)
            logger.LogInformation("skills: {Name} takes the shipped files {Files}", skill.Name, string.Join(", ", written.Select(file => file.Path)));
    }

    // The shipped files whose copy in the skill's folder differs from them (an edit); a missing copy isn't one.
    private async Task<List<SkillPackageFile>> LocallyEditedAsync(string name, IReadOnlyList<SkillPackageFile> shipped, CancellationToken cancellation)
    {
        var isEdited = await Task.WhenAll(shipped.Select(file => IsLocallyEditedAsync(name, file, cancellation)));

        return shipped.Where((_, index) => isEdited[index]).ToList();
    }

    private async Task<bool> IsLocallyEditedAsync(string name, SkillPackageFile file, CancellationToken cancellation)
    {
        var current = await files.ReadOwnFileAsync(name, file.Path, cancellation);

        return current is not null && !current.AsSpan().SequenceEqual(file.Bytes);
    }

    private static Dictionary<string, string> FileHashes(ShippedSkillFile skill)
    {
        return skill.SupportingFiles.ToDictionary(file => file.Path, file => SkillEditing.ContentHash(file.Bytes));
    }

    private Task TellReplacedAsync(CancellationToken cancellation)
    {
        return replaced.Count == 0 ? Task.CompletedTask : replacedEdits.AddSkillsAsync(replaced, cancellation);
    }

    // The text that was there is a revision either way; it is the user's edit unless it is the text the last start shipped.
    private static bool IsEdited(string current, ShippedSkillRecord? previous)
    {
        return previous is null || previous.Hash != SkillEditing.ContentHash(current);
    }

    private static ReplacedEdit ReplacedSkill(string name)
    {
        return new ReplacedEdit($"skill {name}", KeptAsRevision, $"/skills/{Uri.EscapeDataString(name)}", DateTime.UtcNow);
    }

    private async Task<int> KeepEditAsync(string name, string content, CancellationToken cancellation)
    {
        var revision = new SkillRevision { Name = name, Folder = options.Value.Editable, Content = content };

        db.SkillRevisions.Add(revision);
        await db.SaveChangesAsync(cancellation);

        return revision.Id;
    }
}
