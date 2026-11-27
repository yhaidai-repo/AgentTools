using Alba;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Skills;
using PowerLoom.Features.Skills.Models;

namespace PowerLoom.Api.Tests.Skills;

[Collection(PowerLoomCollection.Name)]
public sealed class SkillRemovalTests(PowerLoomHost host)
{
    private const string Skill = "---\ndescription: A removable skill\n---\n\n# Removable\n";

    private readonly SkillTestFolders _folders = new(host);

    [Fact]
    public async Task A_removal_moves_the_folder_to_the_trash_and_keeps_a_revision()
    {
        await _folders.ResetAsync("gone-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "gone-skill", Skill);
        await SkillTestFolders.WriteAsync(_folders.User, "gone-skill", "Notes", "references/notes.md");

        var response = await host.Host.PostJson(new RemoveSkillRequest(SkillEditing.ContentHash(Skill)), "/api/skills/gone-skill/remove").Receive<RemovedSkill>();
        var revision = Assert.Single(await _folders.RevisionsAsync("gone-skill"));

        Assert.Equal("gone-skill", response!.Name);
        Assert.StartsWith(Path.Combine(_folders.User, ".trash", "gone-skill-"), response.TrashedTo);
        Assert.False(Directory.Exists(Path.Combine(_folders.User, "gone-skill")));
        Assert.Equal(Skill, await File.ReadAllTextAsync(Path.Combine(response.TrashedTo, "SKILL.md")));
        Assert.Equal("Notes", await File.ReadAllTextAsync(Path.Combine(response.TrashedTo, "references", "notes.md")));
        Assert.Equal((_folders.User, Skill), (revision.Folder, revision.Content));
    }

    [Fact]
    public async Task A_stale_hash_removes_nothing()
    {
        await _folders.ResetAsync("changed-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "changed-skill", Skill);

        var detail = await RefusalAsync("changed-skill", "nope", 409);

        Assert.Contains("changed since you opened it", detail);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.User, "changed-skill"));
        Assert.Empty(await _folders.RevisionsAsync("changed-skill"));
    }

    [Fact]
    public async Task A_shipped_skill_is_not_removed()
    {
        await _folders.ResetAsync("kept-skill");
        await SkillTestFolders.WriteAsync(_folders.Own, "kept-skill", Skill);
        var record = new ShippedSkillRecord(SkillEditing.ContentHash(Skill), DateTime.UtcNow, null);

        await _folders.SaveAsync(ShippedSkillsRefresher.SettingKey, new ShippedSkillsSetting(new Dictionary<string, ShippedSkillRecord> { ["kept-skill"] = record }));

        var detail = await RefusalAsync("kept-skill", SkillEditing.ContentHash(Skill), 400);

        Assert.Contains("PowerLoom ships kept-skill", detail);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.Own, "kept-skill"));
        Assert.Empty(await _folders.RevisionsAsync("kept-skill"));
    }

    [Fact]
    public async Task A_skill_in_a_view_only_folder_is_not_removed()
    {
        await _folders.ResetAsync("viewed-skill");
        await SkillTestFolders.WriteAsync(_folders.Other, "viewed-skill", Skill);

        var detail = await RefusalAsync("viewed-skill", SkillEditing.ContentHash(Skill), 400);

        Assert.Contains("which PowerLoom only views", detail);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.Other, "viewed-skill"));
        Assert.Empty(await _folders.RevisionsAsync("viewed-skill"));
    }

    private async Task<string?> RefusalAsync(string name, string hash, int status)
    {
        var response = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new RemoveSkillRequest(hash)).ToUrl($"/api/skills/{name}/remove");
            scenario.StatusCodeShouldBe(status);
        });

        return (await response.ReadAsJsonAsync<ProblemDetails>())!.Detail;
    }
}
