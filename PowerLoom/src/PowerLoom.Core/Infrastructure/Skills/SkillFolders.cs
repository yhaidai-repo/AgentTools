using Microsoft.Extensions.Options;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Infrastructure.Skills;

// The folders every host searches for skills (core's resolveSkillFolders): Skills:Folders with the user's root replaced
// by the folders Settings → Agents switches on. Read per request, so a saved setting applies without a restart.
public sealed class SkillFolders(PowerLoomDbContext db, IOptions<SkillsOptions> options)
{
    public const string SettingKey = "skills:folders";

    private string UserRoot => options.Value.UserRoot;

    public async Task<IReadOnlyList<string>> SearchOrderAsync(CancellationToken cancellation)
    {
        if (UserRoot.Length == 0)
            return options.Value.Folders;

        var setting = await SettingAsync(cancellation);
        var userFolders = setting.Folders.Where(folder => folder.Enabled).Select(folder => UserFolder(folder.Path)).OfType<string>().ToList();

        return options.Value.Folders.SelectMany(folder => folder == UserRoot ? userFolders : [folder]).ToList();
    }

    // Where uploads and the user's new skills go; null when this install mounts no user root.
    public async Task<string?> UploadFolderAsync(CancellationToken cancellation)
    {
        if (UserRoot.Length == 0)
            return null;

        return UserFolder((await SettingAsync(cancellation)).UploadFolder);
    }

    // PowerLoom writes its own folder and the user's (user decision 2026-11-27); other folders (DevHub) are view-only.
    public bool IsWritable(string folder)
    {
        var isOwn = options.Value.Editable.Length > 0 && folder == options.Value.Editable;

        return isOwn || IsUnderUserRoot(folder);
    }

    private async Task<SkillFolderSetting> SettingAsync(CancellationToken cancellation)
    {
        return await GlobalSettings.ReadAsync<SkillFolderSetting>(db, SettingKey, cancellation) ?? SkillFolderSetting.Default;
    }

    // The web validates the setting; a path that would still leave the root is skipped here.
    private string? UserFolder(string relative)
    {
        var folder = relative == "." ? UserRoot : $"{UserRoot}/{relative}";

        return IsUnderUserRoot(folder) ? folder : null;
    }

    private bool IsUnderUserRoot(string folder)
    {
        if (UserRoot.Length == 0)
            return false;

        var relative = Path.GetRelativePath(Path.GetFullPath(UserRoot), Path.GetFullPath(folder));
        var isOutside = relative == ".." || relative.StartsWith($"..{Path.DirectorySeparatorChar}", StringComparison.Ordinal) || Path.IsPathRooted(relative);

        return !isOutside;
    }
}
