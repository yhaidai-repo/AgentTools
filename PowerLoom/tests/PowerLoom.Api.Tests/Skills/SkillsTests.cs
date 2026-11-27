using System.Net.Http.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Skills;
using PowerLoom.Features.Skills.Models;
using PowerLoom.Infrastructure.Skills.Models;
using PowerLoom.Persistence;

namespace PowerLoom.Api.Tests.Skills;

[Collection(PowerLoomCollection.Name)]
public sealed class SkillsTests(PowerLoomHost host)
{
    private const string Original = "---\ndescription: Reviews code\n---\n\n# Review\n";
    private const string Edited = "---\ndescription: Reviews code well\n---\n\n# Review v2\n";

    private readonly SkillTestFolders _folders = new(host);

    [Fact]
    public async Task A_save_keeps_the_old_version_refuses_a_stale_hash_and_a_restore_brings_it_back()
    {
        var file = Path.Combine(host.SkillsRoot, "own", "my-skill", "SKILL.md");

        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        Directory.CreateDirectory(Path.Combine(host.SkillsRoot, "other", "their-skill"));
        await File.WriteAllTextAsync(file, Original);
        await File.WriteAllTextAsync(Path.Combine(host.SkillsRoot, "other", "their-skill", "SKILL.md"), Original);

        var stale = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveSkillRequest(Edited, "nope")).ToUrl("/api/skills/my-skill");
            scenario.StatusCodeShouldBe(409);
        });
        var foreign = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveSkillRequest(Edited, SkillEditing.ContentHash(Original))).ToUrl("/api/skills/their-skill");
            scenario.StatusCodeShouldBe(400);
        });
        var saved = await host.Host.PutJson(new SaveSkillRequest(Edited, SkillEditing.ContentHash(Original)), "/api/skills/my-skill").Receive<SavedSkill>();
        var revisionId = await RevisionIdAsync();
        var restored = await host.Host.PostJson(new RestoreRequest(SkillEditing.ContentHash(Edited)), $"/api/skills/my-skill/revisions/{revisionId}/restore").Receive<SavedSkill>();

        Assert.Contains("changed since you opened it", await stale.ReadAsTextAsync());
        Assert.Contains("which PowerLoom only views", await foreign.ReadAsTextAsync());
        Assert.True(saved!.Changed);
        Assert.True(restored!.Changed && restored.RestoredFrom is not null);
        Assert.Equal(Original, await File.ReadAllTextAsync(file));
        Assert.Equal(2, await RevisionCountAsync());
    }

    [Fact]
    public async Task A_save_in_the_users_folder_writes_the_file_and_keeps_the_old_version()
    {
        await _folders.ResetAsync("user-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "user-skill", Original);

        var saved = await host.Host.PutJson(new SaveSkillRequest(Edited, SkillEditing.ContentHash(Original)), "/api/skills/user-skill").Receive<SavedSkill>();
        var revision = Assert.Single(await _folders.RevisionsAsync("user-skill"));

        Assert.True(saved!.Changed);
        Assert.Equal(Edited, await SkillTestFolders.ReadAsync(_folders.User, "user-skill"));
        Assert.Equal((_folders.User, Original), (revision.Folder, revision.Content));
    }

    [Fact]
    public async Task The_folder_setting_searches_only_enabled_folders_and_uploads_to_the_chosen_one()
    {
        await _folders.ResetAsync("team-skill", "hidden-skill", "root-only-skill", "uploaded-skill");
        await SkillTestFolders.WriteAsync($"{_folders.User}/team", "team-skill", Original);
        await SkillTestFolders.WriteAsync($"{_folders.User}/hidden", "hidden-skill", Original);
        await SkillTestFolders.WriteAsync(_folders.User, "root-only-skill", Original);
        await _folders.SaveSettingAsync(new SkillFolderSetting([new SkillFolderEntry("team", true), new SkillFolderEntry("hidden", false)], "team"));
        var request = new SaveSkillRequest(Edited, SkillEditing.ContentHash(Original));


        await host.Host.PutJson(request, "/api/skills/team-skill").Receive<SavedSkill>();
        await SaveShouldBeNotFoundAsync("hidden-skill", request);
        await SaveShouldBeNotFoundAsync("root-only-skill", request);
        using var response = await SkillUploads.PostAsync(host, false, ("uploaded-skill/SKILL.md", Original));
        var uploaded = await response.Content.ReadFromJsonAsync<UploadedSkills>();

        Assert.Equal(Edited, await SkillTestFolders.ReadAsync($"{_folders.User}/team", "team-skill"));
        Assert.Equal($"{_folders.User}/team", uploaded!.Folder);
        Assert.Equal(Original, await SkillTestFolders.ReadAsync($"{_folders.User}/team", "uploaded-skill"));
    }

    [Fact]
    public async Task A_new_skill_in_the_users_folder_lands_in_the_upload_folder()
    {
        await _folders.ResetAsync("new-user-skill");
        await _folders.SaveSettingAsync(new SkillFolderSetting([new SkillFolderEntry("team", true)], "team"));

        await host.Host.PostJson(new CreateSkillRequest("new-user-skill", Original, true), "/api/skills").Receive<SavedSkill>();

        Assert.Equal(Original, await SkillTestFolders.ReadAsync($"{_folders.User}/team", "new-user-skill"));
        Assert.False(Directory.Exists(Path.Combine(_folders.Own, "new-user-skill")));
    }

    private async Task SaveShouldBeNotFoundAsync(string name, SaveSkillRequest request)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl($"/api/skills/{name}");
            scenario.StatusCodeShouldBe(404);
        });
    }

    private async Task<int> RevisionIdAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SkillRevisions.Where(row => row.Name == "my-skill").OrderBy(row => row.Id).Select(row => row.Id).FirstAsync();
    }

    private async Task<int> RevisionCountAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().SkillRevisions.CountAsync(row => row.Name == "my-skill");
    }
}
