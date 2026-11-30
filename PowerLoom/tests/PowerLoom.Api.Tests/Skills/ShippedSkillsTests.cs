using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PowerLoom.Features.Skills;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Features.Updates;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.Skills;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Skills;

[Collection(PowerLoomCollection.Name)]
public sealed class ShippedSkillsTests(PowerLoomHost host)
{
    private const string Checklist = "---\ndescription: The checklist\n---\n\n# Checklist v1\n";
    private const string ChecklistV2 = "---\ndescription: The checklist\n---\n\n# Checklist v2\n";
    private const string Edited = "---\ndescription: The checklist\n---\n\n# My own checklist\n";
    private const string Guide = "---\ndescription: The guide\n---\n\n# Guide\n";

    private string Own => Path.Combine(host.SkillsRoot, "shipped-own");

    private string Shipped => Path.Combine(host.SkillsRoot, "shipped-image");

    [Fact]
    public async Task A_start_puts_the_shipped_text_over_an_edit_once_keeping_the_edit_as_a_revision()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await WriteAsync(Shipped, "shipped-guide", Guide);
        await WriteAsync(Own, "shipped-checklist", Edited);
        await WriteAsync(Own, "shipped-guide", Guide);

        await RefreshAsync();
        var first = await SettingAsync();

        Assert.Equal(Checklist, await ReadAsync("shipped-checklist"));
        Assert.Equal([Edited], await RevisionsAsync("shipped-checklist"));
        Assert.NotNull(first.Skills["shipped-checklist"].ReplacedRevisionId);
        Assert.Null(first.Skills["shipped-guide"].ReplacedRevisionId);
        Assert.Empty(await RevisionsAsync("shipped-guide"));
    }

    [Fact]
    public async Task An_edit_after_the_upgrade_stays_until_the_shipped_text_changes_again()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await RefreshAsync();
        await WriteAsync(Own, "shipped-checklist", Edited);

        await RefreshAsync();
        var afterRestart = await ReadAsync("shipped-checklist");
        await WriteAsync(Shipped, "shipped-checklist", ChecklistV2);
        await RefreshAsync();

        Assert.Equal(Edited, afterRestart);
        Assert.Equal(ChecklistV2, await ReadAsync("shipped-checklist"));
        Assert.Equal([Edited], await RevisionsAsync("shipped-checklist"));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RefreshAsync_RenamedSkill_MovesTheRecordAndPreservesAnEditOnce(bool edited)
    {
        const string legacy = "powerloom-support-guide";
        const string renamed = "powerloom-demonstration";
        await ResetAsync();
        await WriteAsync(Shipped, legacy, Guide);
        await RefreshAsync();
        if (edited)
            await WriteAsync(Own, legacy, Edited);
        using (var scope = host.Host.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
            db.SkillRevisions.Add(new SkillRevision { Name = legacy, Folder = Own, Content = Checklist });
            await db.SaveChangesAsync();
        }
        DeleteFolder(Path.Combine(Shipped, legacy));
        await WriteAsync(Shipped, renamed, ChecklistV2);

        await RefreshAsync();
        await RefreshAsync();
        var setting = await SettingAsync();

        Assert.False(Directory.Exists(Path.Combine(Own, legacy)));
        Assert.False(setting.Skills.ContainsKey(legacy));
        Assert.Equal(SkillEditing.ContentHash(ChecklistV2), setting.Skills[renamed].Hash);
        Assert.Equal(ChecklistV2, await ReadAsync(renamed));
        Assert.Equal(edited ? [Checklist, Edited] : [Checklist], await RevisionsAsync(renamed));
        Assert.Empty(await RevisionsAsync(legacy));
    }

    [Fact]
    public async Task RefreshAsync_NoShippedReplacement_KeepsTheLegacySkill()
    {
        await ResetAsync();
        await WriteAsync(Own, "powerloom-support-guide", Edited);

        await RefreshAsync();

        Assert.Equal(Edited, await ReadAsync("powerloom-support-guide"));
        Assert.False(Directory.Exists(Path.Combine(Own, "powerloom-demonstration")));
    }

    [Fact]
    public async Task A_refresh_writes_supporting_files_and_records_their_hashes()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-guide", Guide);
        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "Guideline v1");
        await WriteFileAsync(Shipped, "shipped-guide", "references/page.md", "Page v1");

        await RefreshAsync();
        var record = (await SettingAsync()).Skills["shipped-guide"];

        Assert.Equal("Guideline v1", await ReadFileAsync("shipped-guide", "guideline.md"));
        Assert.Equal("Page v1", await ReadFileAsync("shipped-guide", "references/page.md"));
        Assert.Equal(["guideline.md", "references/page.md"], record.Files!.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(SkillEditing.ContentHash("Page v1"), record.Files["references/page.md"]);
    }

    [Fact]
    public async Task A_hand_edited_supporting_file_stays_until_the_shipped_file_changes()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-guide", Guide);
        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "Guideline v1");
        await WriteFileAsync(Shipped, "shipped-guide", "references/page.md", "Page v1");
        await RefreshAsync();
        await WriteFileAsync(Own, "shipped-guide", "guideline.md", "My guideline");

        await RefreshAsync();
        var afterRestart = await ReadFileAsync("shipped-guide", "guideline.md");

        await WriteFileAsync(Shipped, "shipped-guide", "references/page.md", "Page v2");
        await RefreshAsync();
        var afterAnotherFileChanged = await ReadFileAsync("shipped-guide", "guideline.md");

        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "Guideline v2");
        await RefreshAsync();

        Assert.Equal("My guideline", afterRestart);
        Assert.Equal("My guideline", afterAnotherFileChanged);
        Assert.Equal("Page v2", await ReadFileAsync("shipped-guide", "references/page.md"));
        Assert.Equal("Guideline v2", await ReadFileAsync("shipped-guide", "guideline.md"));
    }

    [Fact]
    public async Task A_change_of_only_the_supporting_files_leaves_the_edited_text_and_its_record()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await WriteFileAsync(Shipped, "shipped-checklist", "guideline.md", "Guideline v1");
        await WriteAsync(Own, "shipped-checklist", Edited);
        await RefreshAsync();
        var first = (await SettingAsync()).Skills["shipped-checklist"];

        await WriteAsync(Own, "shipped-checklist", Edited);
        await WriteFileAsync(Shipped, "shipped-checklist", "guideline.md", "Guideline v2");

        await RefreshAsync();
        var second = (await SettingAsync()).Skills["shipped-checklist"];

        Assert.Equal(Edited, await ReadAsync("shipped-checklist"));
        Assert.Equal("Guideline v2", await ReadFileAsync("shipped-checklist", "guideline.md"));
        Assert.Equal([Edited], await RevisionsAsync("shipped-checklist"));
        Assert.Equal((first.AppliedAt, first.ReplacedRevisionId), (second.AppliedAt, second.ReplacedRevisionId));
        Assert.Equal(SkillEditing.ContentHash("Guideline v2"), second.Files!["guideline.md"]);
    }

    [Fact]
    public async Task A_new_shipped_text_keeps_a_hand_edit_of_an_unchanged_supporting_file()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await WriteFileAsync(Shipped, "shipped-checklist", "guideline.md", "Guideline v1");
        await RefreshAsync();
        await WriteFileAsync(Own, "shipped-checklist", "guideline.md", "My guideline");
        await WriteAsync(Shipped, "shipped-checklist", ChecklistV2);

        await RefreshAsync();

        Assert.Equal(ChecklistV2, await ReadAsync("shipped-checklist"));
        Assert.Equal("My guideline", await ReadFileAsync("shipped-checklist", "guideline.md"));
    }

    [Fact]
    public async Task A_record_without_file_hashes_takes_every_shipped_file_and_leaves_the_text()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await WriteFileAsync(Shipped, "shipped-checklist", "guideline.md", "Guideline v1");
        await WriteAsync(Own, "shipped-checklist", Edited);
        await WriteFileAsync(Own, "shipped-checklist", "guideline.md", "An older guideline");
        await SaveSettingAsync("shipped-checklist", new ShippedSkillRecord(SkillEditing.ContentHash(Checklist), DateTime.UtcNow, null));

        await RefreshAsync();

        Assert.Equal(Edited, await ReadAsync("shipped-checklist"));
        Assert.Equal("Guideline v1", await ReadFileAsync("shipped-checklist", "guideline.md"));
        Assert.Empty(await RevisionsAsync("shipped-checklist"));
        Assert.Equal(["guideline.md"], (await SettingAsync()).Skills["shipped-checklist"].Files!.Keys);
    }

    [Fact]
    public async Task A_file_the_image_no_longer_ships_stays_on_disk()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-guide", Guide);
        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "Guideline v1");
        await RefreshAsync();
        File.Delete(Path.Combine(Shipped, "shipped-guide", "guideline.md"));
        await WriteAsync(Shipped, "shipped-guide", ChecklistV2);

        await RefreshAsync();

        Assert.Equal("Guideline v1", await ReadFileAsync("shipped-guide", "guideline.md"));
        Assert.Empty((await SettingAsync()).Skills["shipped-guide"].Files!);
    }

    [Fact]
    public async Task The_first_start_on_skills_from_git_keeps_an_edit_a_folder_build_had_shipped()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Edited);
        await WriteAsync(Own, "shipped-checklist", Edited);
        await RefreshAsync();
        var folderBuilt = (await SettingAsync()).Skills["shipped-checklist"];

        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await MarkShippedFromGitAsync();
        await RefreshAsync();
        var fromGit = (await SettingAsync()).Skills["shipped-checklist"];
        await RefreshAsync();

        Assert.False(folderBuilt.FromGit);
        Assert.Equal(Edited, await ReadAsync("shipped-checklist"));
        Assert.Equal([Checklist], await RevisionsAsync("shipped-checklist"));
        Assert.True(fromGit.FromGit);
        Assert.Equal(SkillEditing.ContentHash(Checklist), fromGit.Hash);
        Assert.Null(fromGit.ReplacedRevisionId);
    }

    [Fact]
    public async Task The_first_start_on_skills_from_git_keeps_a_hand_edited_supporting_file()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-guide", Guide);
        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "My guideline");
        await WriteAsync(Own, "shipped-guide", Guide);
        await WriteFileAsync(Own, "shipped-guide", "guideline.md", "My guideline");
        await RefreshAsync();

        await WriteFileAsync(Shipped, "shipped-guide", "guideline.md", "Guideline v1");
        await WriteFileAsync(Shipped, "shipped-guide", "references/page.md", "Page v1");
        await MarkShippedFromGitAsync();
        await RefreshAsync();
        var record = (await SettingAsync()).Skills["shipped-guide"];

        Assert.Equal("My guideline", await ReadFileAsync("shipped-guide", "guideline.md"));
        Assert.Equal("Page v1", await ReadFileAsync("shipped-guide", "references/page.md"));
        Assert.Equal(SkillEditing.ContentHash("Guideline v1"), record.Files!["guideline.md"]);
        Assert.True(record.FromGit);
    }

    [Fact]
    public async Task After_the_first_start_from_git_a_new_shipped_text_replaces_an_edit_as_before()
    {
        await ResetAsync();
        await WriteAsync(Shipped, "shipped-checklist", Checklist);
        await MarkShippedFromGitAsync();
        await RefreshAsync();
        await WriteAsync(Own, "shipped-checklist", Edited);

        await WriteAsync(Shipped, "shipped-checklist", ChecklistV2);
        await RefreshAsync();

        Assert.Equal(ChecklistV2, await ReadAsync("shipped-checklist"));
        Assert.Equal([Edited], await RevisionsAsync("shipped-checklist"));
    }

    private Task MarkShippedFromGitAsync()
    {
        return File.WriteAllTextAsync(Path.Combine(Shipped, SkillFiles.ShippedFromGitMarker), "commit");
    }

    private async Task RefreshAsync()
    {
        var options = Options.Create(new SkillsOptions { Folders = [Own], Editable = Own, Shipped = Shipped });
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await new ShippedSkillsRefresher(db, new SkillFiles(new SkillFolders(db, options), options), options, new ReplacedEditsStore(db, new AgentConfigReader(db), TimeProvider.System), NullLogger<ShippedSkillsRefresher>.Instance).RefreshAsync(CancellationToken.None);
    }

    private async Task ResetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        DeleteFolder(Own);
        DeleteFolder(Shipped);
        await GlobalSettings.DeleteAsync(db, ShippedSkillsRefresher.SettingKey, CancellationToken.None);
        await db.SkillRevisions.Where(row => row.Name.StartsWith("shipped-") || row.Name == "powerloom-demonstration" || row.Name == "powerloom-support-guide").ExecuteDeleteAsync();
    }

    private static void DeleteFolder(string folder)
    {
        if (Directory.Exists(folder))
            Directory.Delete(folder, recursive: true);
    }

    private static async Task WriteAsync(string root, string name, string content)
    {
        Directory.CreateDirectory(Path.Combine(root, name));
        await File.WriteAllTextAsync(Path.Combine(root, name, "SKILL.md"), content);
    }

    private static async Task WriteFileAsync(string root, string name, string file, string content)
    {
        var path = Path.Combine(root, name, file);

        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllTextAsync(path, content);
    }

    private Task<string> ReadAsync(string name)
    {
        return ReadFileAsync(name, "SKILL.md");
    }

    private Task<string> ReadFileAsync(string name, string file)
    {
        return File.ReadAllTextAsync(Path.Combine(Own, name, file));
    }

    private async Task SaveSettingAsync(string name, ShippedSkillRecord record)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var setting = new ShippedSkillsSetting(new Dictionary<string, ShippedSkillRecord> { [name] = record });

        await GlobalSettings.SaveAsync(db, ShippedSkillsRefresher.SettingKey, setting, CancellationToken.None);
    }

    private async Task<ShippedSkillsSetting> SettingAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return (await GlobalSettings.ReadAsync<ShippedSkillsSetting>(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), ShippedSkillsRefresher.SettingKey, CancellationToken.None))!;
    }

    private async Task<List<string>> RevisionsAsync(string name)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SkillRevisions.Where(row => row.Name == name).OrderBy(row => row.Id).Select(row => row.Content).ToListAsync();
    }
}
