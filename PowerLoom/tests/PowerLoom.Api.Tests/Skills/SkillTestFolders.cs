using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Skills;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Skills;

// The test host's skill folders and the rows the skill tests read and seed.
internal sealed class SkillTestFolders(PowerLoomHost host)
{
    public string Own => Path.Combine(host.SkillsRoot, "own");

    public string User => Path.Combine(host.SkillsRoot, "user");

    public string Other => Path.Combine(host.SkillsRoot, "other");

    // The host and its database are shared by the whole run: the user's folder, both settings and the named skills start empty.
    public async Task ResetAsync(params string[] names)
    {
        DeleteFolder(User);

        foreach (var name in names)
            DeleteSkill(name);

        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await GlobalSettings.DeleteAsync(db, SkillFolders.SettingKey, CancellationToken.None);
        await GlobalSettings.DeleteAsync(db, ShippedSkillsRefresher.SettingKey, CancellationToken.None);
        await db.SkillRevisions.Where(row => names.Contains(row.Name)).ExecuteDeleteAsync();
    }

    public static async Task WriteAsync(string folder, string name, string content, string file = SkillContent.FileName)
    {
        var path = Path.Combine(folder, name, file);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllTextAsync(path, content);
    }

    public static Task<string> ReadAsync(string folder, string name, string file = SkillContent.FileName)
    {
        return File.ReadAllTextAsync(Path.Combine(folder, name, file));
    }

    public Task SaveSettingAsync(SkillFolderSetting setting)
    {
        return SaveAsync(SkillFolders.SettingKey, setting);
    }

    public async Task SaveAsync<T>(string key, T value)
    {
        using var scope = host.Host.Services.CreateScope();

        await GlobalSettings.SaveAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), key, value, CancellationToken.None);
    }

    public async Task<List<SkillRevision>> RevisionsAsync(string name)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SkillRevisions.Where(row => row.Name == name).OrderBy(row => row.Id).ToListAsync();
    }

    private void DeleteSkill(string name)
    {
        DeleteFolder(Path.Combine(Own, name));
        DeleteFolder(Path.Combine(Other, name));
    }

    private static void DeleteFolder(string folder)
    {
        if (Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }
}
