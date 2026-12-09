using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Vaults.Notes;
using System.Net;
using Alba;
using PowerLoom.Features.Vaults.Notes.Models;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Api.Tests.Vaults;

[Collection(PowerLoomCollection.Name)]
public sealed class VaultNotesEndpointsTests(PowerLoomHost host)
{
    private readonly string _notes = $"/api/vaults/{PowerLoomHost.Vault}/notes";

    [Fact]
    public async Task Write_creates_the_note_and_a_repeat_writes_nothing()
    {
        var first = await Post("write", new NoteContentRequest("notes-api/write/a.md", "# A\n"));
        var file = FileOf("notes-api/write/a.md");
        File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-1));
        var stamp = File.GetLastWriteTimeUtc(file);

        var again = await Post("write", new NoteContentRequest("notes-api/write/a.md", "# A\n"));

        Assert.True(first.Changed);
        Assert.False(again.Changed);
        Assert.Equal(stamp, File.GetLastWriteTimeUtc(file));
        Assert.Equal("# A\n", await File.ReadAllTextAsync(file));
    }

    [Fact]
    public async Task Write_replaces_a_changed_note()
    {
        await Post("write", new NoteContentRequest("notes-api/write/b.md", "one"));

        var second = await Post("write", new NoteContentRequest("notes-api/write/b.md", "two"));

        Assert.True(second.Changed);
        Assert.Equal("two", await File.ReadAllTextAsync(FileOf("notes-api/write/b.md")));
    }

    [Fact]
    public async Task Write_takes_the_files_a_snapshot_is_made_of()
    {
        await Post("write", new NoteContentRequest(".sql-snapshots/shop/20261108T101500Z/01-schema-pre.sql", "CREATE TABLE a"));
        await Post("write", new NoteContentRequest(".sql-snapshots/shop/20261108T101500Z/snapshot.json", "{}"));

        Assert.True(File.Exists(FileOf(".sql-snapshots/shop/20261108T101500Z/01-schema-pre.sql")));
    }

    [Fact]
    public async Task Create_only_never_overwrites_other_text_and_a_repeat_changes_nothing()
    {
        await Post("write", new NoteContentRequest("notes-api/create/snap.sql", "first", CreateOnly: true));

        var same = await Post("write", new NoteContentRequest("notes-api/create/snap.sql", "first", CreateOnly: true));
        await Refused("write", new NoteContentRequest("notes-api/create/snap.sql", "second", CreateOnly: true), HttpStatusCode.Conflict);

        Assert.False(same.Changed);
        Assert.Equal("first", await File.ReadAllTextAsync(FileOf("notes-api/create/snap.sql")));
    }

    [Theory]
    [InlineData("../outside.md")]
    [InlineData("notes-api/../../outside.md")]
    [InlineData("/etc/outside.md")]
    [InlineData("\\outside.md")]
    [InlineData("C:/outside.md")]
    [InlineData("")]
    [InlineData(".trash/a.md")]
    [InlineData(".Trash/a.md")]
    [InlineData("root.md")]
    [InlineData("AGENTS.md")]
    [InlineData("POWERLOOM.md")]
    [InlineData("CLAUDE.md")]
    [InlineData(".mcp.json")]
    [InlineData(".obsidian/app.json")]
    [InlineData(".usage/usage.jsonl")]
    [InlineData(".sql-snapshots.md")]
    [InlineData(".other/shop/a.md")]
    [InlineData("notes-api/.hidden/a.md")]
    [InlineData("notes-api/.a.md.lock")]
    [InlineData("notes-api/a.md:stream")]
    [InlineData("notes-api/a\u0001b.md")]
    [InlineData("notes-api/a.md.")]
    [InlineData("notes-api/a.md ")]
    [InlineData("notes-api/run.exe")]
    [InlineData("notes-api/no-extension")]
    public async Task A_path_outside_the_vault_or_that_is_the_vaults_own_is_refused(string path)
    {
        await Refused("write", new NoteContentRequest(path, "x"), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task A_path_through_a_link_is_refused()
    {
        var outside = Directory.CreateTempSubdirectory("powerloom-outside-").FullName;
        var link = FileOf("notes-api/link");
        Directory.CreateDirectory(Path.GetDirectoryName(link)!);

        if (!TryLink(link, outside))
            return;

        await Refused("write", new NoteContentRequest("notes-api/link/escaped.md", "x"), HttpStatusCode.BadRequest);

        Assert.False(File.Exists(Path.Combine(outside, "escaped.md")));
    }

    [Fact]
    public async Task A_directory_at_the_path_is_a_conflict_not_an_error()
    {
        Directory.CreateDirectory(FileOf("notes-api/io/folder.md"));

        await Refused("write", new NoteContentRequest("notes-api/io/folder.md", "x"), HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task A_file_used_as_a_parent_is_a_conflict_not_an_error()
    {
        await Post("write", new NoteContentRequest("notes-api/io/parent.md", "a file"));

        await Refused("write", new NoteContentRequest("notes-api/io/parent.md/child.md", "x"), HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task A_write_waits_for_the_notes_lock()
    {
        var file = FileOf("notes-api/lock/held.md");
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        var held = await NoteLock.TryEnterAsync(file, CancellationToken.None);

        var write = Post("write", new NoteContentRequest("notes-api/lock/held.md", "after the lock"));
        await Task.Delay(400);
        var finishedWhileHeld = write.IsCompleted;
        held!.Dispose();
        var result = await write;

        Assert.False(finishedWhileHeld);
        Assert.True(result.Changed);
        Assert.Equal("after the lock", await File.ReadAllTextAsync(file));
    }

    [Fact]
    public async Task A_snapshot_file_over_the_default_body_limit_is_written()
    {
        var content = new string('x', 35 * 1024 * 1024);

        await Post("write", new NoteContentRequest("notes-api/big/data.sql", content, CreateOnly: true));

        Assert.Equal(content.Length, new FileInfo(FileOf("notes-api/big/data.sql")).Length);
    }

    [Fact]
    public void The_write_endpoint_carries_its_own_body_limit()
    {
        var endpoint = host.Host.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .Single(candidate => (candidate as RouteEndpoint)?.RoutePattern.RawText == "/api/vaults/{vault}/notes/write");

        Assert.Equal(VaultNoteEndpoints.MaxBodyBytes, endpoint.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize);
    }

    [Fact]
    public async Task Trash_moves_the_note_into_the_trash_and_a_repeat_changes_nothing()
    {
        await Post("write", new NoteContentRequest("notes-api/trash/old.md", "old"));

        var first = await Post("trash", new NotePathRequest("notes-api/trash/old.md"));
        var again = await Post("trash", new NotePathRequest("notes-api/trash/old.md"));

        Assert.True(first.Changed);
        Assert.False(again.Changed);
        Assert.False(File.Exists(FileOf("notes-api/trash/old.md")));
        Assert.Equal("old", await File.ReadAllTextAsync(FileOf(".trash/notes-api/trash/old.md")));
    }

    [Fact]
    public async Task Trash_keeps_the_lock_file_because_another_writer_may_hold_it()
    {
        await Post("write", new NoteContentRequest("notes-api/residue/gone.md", "x"));

        await Post("trash", new NotePathRequest("notes-api/residue/gone.md"));

        Assert.True(File.Exists(NoteLock.LockFileOf(FileOf("notes-api/residue/gone.md"))));
    }

    [Fact]
    public async Task Trash_of_a_note_that_is_nowhere_is_not_found_and_makes_no_folder()
    {
        await Refused("trash", new NotePathRequest("notes-api/never/never.md"), HttpStatusCode.NotFound);

        Assert.False(Directory.Exists(FileOf("notes-api/never")));
    }

    [Fact]
    public async Task Delete_draft_removes_the_draft_and_a_missing_one_is_no_error()
    {
        await Post("write", new NoteContentRequest("draft/notes-api-draft.md", "draft"));

        var first = await Post("delete-draft", new NotePathRequest("draft/notes-api-draft.md"));
        var again = await Post("delete-draft", new NotePathRequest("draft/notes-api-draft.md"));

        Assert.True(first.Changed);
        Assert.False(again.Changed);
        Assert.False(File.Exists(FileOf("draft/notes-api-draft.md")));
        Assert.True(File.Exists(NoteLock.LockFileOf(FileOf("draft/notes-api-draft.md"))));
    }

    [Fact]
    public async Task Delete_draft_of_a_missing_folder_makes_no_folder()
    {
        var again = await Post("delete-draft", new NotePathRequest("draft/none-here/x.md"));

        Assert.False(again.Changed);
        Assert.False(Directory.Exists(FileOf("draft/none-here")));
    }

    [Fact]
    public async Task Delete_draft_refuses_a_note_outside_draft()
    {
        await Post("write", new NoteContentRequest("notes-api/keep/keep.md", "keep"));

        await Refused("delete-draft", new NotePathRequest("notes-api/keep/keep.md"), HttpStatusCode.BadRequest);

        Assert.True(File.Exists(FileOf("notes-api/keep/keep.md")));
    }

    [Fact]
    public async Task Append_and_move_are_not_endpoints()
    {
        await Refused("append", new NoteContentRequest("notes-api/x.md", "x"), HttpStatusCode.NotFound);
        await Refused("move", new NotePathRequest("notes-api/x.md"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task An_unknown_vault_is_not_found()
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new NoteContentRequest("a/a.md", "x")).ToUrl("/api/vaults/no-such-vault/notes/write");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });
    }

    private async Task<NoteChanged> Post(string action, object body)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl($"{_notes}/{action}");
            scenario.StatusCodeShouldBeOk();
        });

        return result.ReadAsJson<NoteChanged>()!;
    }

    private async Task Refused(string action, object body, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl($"{_notes}/{action}");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private string FileOf(string path) => Path.Combine(host.VaultRoot, path);

    private static bool TryLink(string link, string target)
    {
        try
        {
            Directory.CreateSymbolicLink(link, target);

            return true;
        }
        catch (Exception error) when (error is UnauthorizedAccessException or IOException)
        {
            return OperatingSystem.IsWindows() && TryJunction(link, target);
        }
    }

    // A directory symlink needs a privilege on Windows; a junction (also a reparse point) does not.
    private static bool TryJunction(string link, string target)
    {
        using var process = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("cmd", $"/c mklink /J \"{link}\" \"{target}\"") { CreateNoWindow = true, RedirectStandardOutput = true });

        process!.WaitForExit();

        return process.ExitCode == 0;
    }
}
