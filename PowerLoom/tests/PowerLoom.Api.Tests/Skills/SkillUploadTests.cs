using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using PowerLoom.Features.Skills.Models;

namespace PowerLoom.Api.Tests.Skills;

[Collection(PowerLoomCollection.Name)]
public sealed class SkillUploadTests(PowerLoomHost host)
{
    private const string Skill = "---\ndescription: An uploaded skill\n---\n\n# Uploaded\n";
    private const string Older = "---\ndescription: An older skill\n---\n\n# Older\n";

    private readonly SkillTestFolders _folders = new(host);

    [Fact]
    public async Task A_zip_writes_the_skill_with_its_supporting_files()
    {
        await _folders.ResetAsync("my-skill");
        var zip = SkillUploads.Zip(("my-skill/SKILL.md", Skill), ("my-skill/references/a.md", "Reference A"));

        using var response = await SkillUploads.PostBytesAsync(host, false, ("my-skill.zip", zip));
        var uploaded = await response.Content.ReadFromJsonAsync<UploadedSkills>();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(["my-skill"], uploaded!.Names);
        Assert.Equal(_folders.User, uploaded.Folder);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.User, "my-skill"));
        Assert.Equal("Reference A", await SkillTestFolders.ReadAsync(_folders.User, "my-skill", "references/a.md"));
    }

    [Fact]
    public async Task A_zip_entry_leaving_its_folder_refuses_the_upload_and_writes_nothing()
    {
        await _folders.ResetAsync("my-skill");
        var zip = SkillUploads.Zip(("my-skill/SKILL.md", Skill), ("../x", "outside"));

        using var response = await SkillUploads.PostBytesAsync(host, false, ("my-skill.zip", zip));

        await AssertRefusedAsync(response, "isn't a path inside a skill's folder");
        AssertNothingWritten();
        Assert.False(File.Exists(Path.Combine(host.SkillsRoot, "x")));
    }

    [Fact]
    public async Task A_zip_with_a_link_entry_is_refused()
    {
        await _folders.ResetAsync("my-skill");
        var zip = SkillUploads.ZipWithLink("my-skill/SKILL.md", Skill, "my-skill/references/link.md", "/etc/passwd");

        using var response = await SkillUploads.PostBytesAsync(host, false, ("my-skill.zip", zip));

        await AssertRefusedAsync(response, "is a link");
        AssertNothingWritten();
    }

    [Fact]
    public async Task An_executable_is_refused()
    {
        await _folders.ResetAsync("my-skill");

        using var response = await SkillUploads.PostAsync(host, false, ("my-skill/SKILL.md", Skill), ("my-skill/tool.exe", "MZ"));

        await AssertRefusedAsync(response, "agents don't read .exe files");
        AssertNothingWritten();
    }

    [Fact]
    public async Task Loose_files_keep_their_paths()
    {
        await _folders.ResetAsync("loose-skill");

        using var response = await SkillUploads.PostAsync(host, false, ("loose-skill/SKILL.md", Skill), ("loose-skill/references/a.md", "Reference A"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.User, "loose-skill"));
        Assert.Equal("Reference A", await SkillTestFolders.ReadAsync(_folders.User, "loose-skill", "references/a.md"));
    }

    [Fact]
    public async Task A_skill_file_at_the_uploads_root_takes_its_frontmatter_name()
    {
        await _folders.ResetAsync("root-skill");
        var named = "---\nname: root-skill\ndescription: At the root\n---\n\n# Root\n";

        using var response = await SkillUploads.PostAsync(host, false, ("SKILL.md", named), ("references/b.md", "Reference B"));
        var uploaded = await response.Content.ReadFromJsonAsync<UploadedSkills>();

        Assert.Equal(["root-skill"], uploaded!.Names);
        Assert.Equal(named, await SkillTestFolders.ReadAsync(_folders.User, "root-skill"));
        Assert.Equal("Reference B", await SkillTestFolders.ReadAsync(_folders.User, "root-skill", "references/b.md"));
    }

    [Fact]
    public async Task A_name_another_folder_has_is_refused()
    {
        await _folders.ResetAsync("clash-skill");
        await SkillTestFolders.WriteAsync(_folders.Other, "clash-skill", Older);

        using var response = await SkillUploads.PostAsync(host, true, ("clash-skill/SKILL.md", Skill));

        await AssertRefusedAsync(response, $"A skill named clash-skill is in {_folders.Other}");
        AssertNothingWritten();
        Assert.Equal(Older, await SkillTestFolders.ReadAsync(_folders.Other, "clash-skill"));
    }

    [Fact]
    public async Task A_skill_the_upload_folder_has_is_refused_without_replace()
    {
        await _folders.ResetAsync("replaced-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "replaced-skill", Older);

        using var response = await SkillUploads.PostAsync(host, false, ("replaced-skill/SKILL.md", Skill));

        await AssertRefusedAsync(response, "replaced-skill exists already");
        Assert.Equal(Older, await SkillTestFolders.ReadAsync(_folders.User, "replaced-skill"));
        Assert.Empty(await _folders.RevisionsAsync("replaced-skill"));
    }

    [Fact]
    public async Task Replace_moves_the_old_folder_to_the_trash_and_keeps_a_revision()
    {
        await _folders.ResetAsync("replaced-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "replaced-skill", Older);
        await SkillTestFolders.WriteAsync(_folders.User, "replaced-skill", "Old notes", "notes.md");

        using var response = await SkillUploads.PostAsync(host, true, ("replaced-skill/SKILL.md", Skill));
        var trashed = Assert.Single(Directory.GetDirectories(Path.Combine(_folders.User, ".trash")));
        var revision = Assert.Single(await _folders.RevisionsAsync("replaced-skill"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(Skill, await SkillTestFolders.ReadAsync(_folders.User, "replaced-skill"));
        Assert.False(File.Exists(Path.Combine(_folders.User, "replaced-skill", "notes.md")));
        Assert.StartsWith("replaced-skill-", Path.GetFileName(trashed));
        Assert.Equal("Old notes", await File.ReadAllTextAsync(Path.Combine(trashed, "notes.md")));
        Assert.Equal((_folders.User, Older), (revision.Folder, revision.Content));
    }

    [Fact]
    public async Task A_skill_folder_beside_a_skill_file_at_the_root_is_refused()
    {
        await _folders.ResetAsync("my-skill");

        using var response = await SkillUploads.PostAsync(host, false, ("SKILL.md", Skill), ("my-skill/SKILL.md", Skill));

        await AssertRefusedAsync(response, "inside another skill's folder");
        AssertNothingWritten();
    }

    [Fact]
    public async Task The_same_path_twice_is_refused()
    {
        await _folders.ResetAsync("my-skill");

        using var response = await SkillUploads.PostAsync(host, false, ("my-skill/SKILL.md", Skill), ("my-skill/SKILL.md", Skill));

        await AssertRefusedAsync(response, "in the upload twice");
        AssertNothingWritten();
    }

    [Fact]
    public async Task Replacing_twice_in_a_row_keeps_both_old_folders_in_the_trash()
    {
        await _folders.ResetAsync("replaced-skill");
        await SkillTestFolders.WriteAsync(_folders.User, "replaced-skill", Older);

        using var first = await SkillUploads.PostAsync(host, true, ("replaced-skill/SKILL.md", Skill));
        using var second = await SkillUploads.PostAsync(host, true, ("replaced-skill/SKILL.md", Skill));

        Assert.Equal((HttpStatusCode.OK, HttpStatusCode.OK), (first.StatusCode, second.StatusCode));
        Assert.Equal(2, Directory.GetDirectories(Path.Combine(_folders.User, ".trash")).Length);
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response, string reason)
    {
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(reason, problem!.Detail);
    }

    // Each test starts without the user's folder, which only a written skill creates.
    private void AssertNothingWritten()
    {
        Assert.False(Directory.Exists(_folders.User));
    }
}
