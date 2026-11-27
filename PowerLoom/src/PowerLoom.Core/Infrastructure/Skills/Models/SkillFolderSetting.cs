namespace PowerLoom.Infrastructure.Skills.Models;

// The config row `skills:folders` (Settings → Agents, saved by the web; core's SkillFolderSetting): the user's folders in
// search order and the one uploads and new skills go to.
public sealed record SkillFolderSetting(List<SkillFolderEntry> Folders, string UploadFolder)
{
    // Before the setting is saved, the whole root is the one user folder, as before the setting existed.
    public static SkillFolderSetting Default { get; } = new([new SkillFolderEntry(".", true)], ".");
}
