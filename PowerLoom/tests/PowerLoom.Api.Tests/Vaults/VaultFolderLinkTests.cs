using Microsoft.Extensions.Options;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.Add;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Infrastructure.Mcp;
using PowerLoom.Infrastructure.VaultScan;

namespace PowerLoom.Api.Tests.Vaults;

// The readers, the trash and the owned files of a vault, which don't go through VaultFiles.
public sealed class VaultFolderLinkTests : IDisposable
{
    private const string Vault = LinkFixture.Vault;

    private readonly LinkFixture links = new();

    private string Root => links.VaultRoot;

    [Fact]
    public async Task A_scan_reads_nothing_through_a_link_out_and_lists_a_note_inside_once()
    {
        LinkFixture.Write(Path.Combine(Root, "project", "note.md"), "note");
        LinkFixture.LinkFolder(Path.Combine(Root, "external"), links.Outside);
        LinkFixture.LinkFolder(Path.Combine(Root, "alias"), Path.Combine(Root, "project"));
        LinkFixture.LinkFolder(Path.Combine(Root, "project", "loop"), Root);
        LinkFixture.TryLinkFile(Path.Combine(Root, "external.md"), links.OutsideFile);

        var index = await new VaultScanner(links.Roots).ScanAsync(Vault, CancellationToken.None);

        Assert.Equal(["project/note.md"], index.Notes.Select(note => note.Path));
        Assert.Null(index.Resolve("external/existing"));
    }

    [Fact]
    public async Task A_usage_log_behind_a_link_out_of_the_vault_is_not_read()
    {
        LinkFixture.Write(Path.Combine(links.Outside, "usage.jsonl"), """{"ts":"2026-01-01T00:00:00Z","file":"a.md","kind":"read"}""");
        LinkFixture.LinkFolder(Path.Combine(Root, ".usage"), links.Outside);

        Assert.Empty(await UsageLog.ReadAsync(Root, CancellationToken.None));
    }

    [Fact]
    public void A_trash_that_links_out_of_the_vault_lists_restores_and_deletes_nothing()
    {
        var trash = new TrashFolder(links.Roots);

        LinkFixture.LinkFolder(Path.Combine(Root, TrashFolder.FolderName), links.Outside);

        Assert.Empty(trash.List(Vault));
        Assert.False(trash.Restore(Vault, "existing.md").Ok);
        Assert.False(trash.Delete(Vault, "existing.md").Ok);
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void A_link_out_inside_the_trash_is_not_listed_through_and_is_refused()
    {
        var trash = new TrashFolder(links.Roots);

        LinkFixture.LinkFolder(Path.Combine(Root, TrashFolder.FolderName, "external"), links.Outside);

        Assert.Empty(trash.List(Vault));
        Assert.False(trash.Restore(Vault, "external/existing.md").Ok);
        Assert.False(trash.Delete(Vault, "external/existing.md").Ok);
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void A_restore_through_a_link_out_of_the_vault_is_refused()
    {
        var trashed = LinkFixture.Write(Path.Combine(Root, TrashFolder.FolderName, "alias", "back.md"), "back");

        LinkFixture.LinkFolder(Path.Combine(Root, "alias"), links.Outside);

        Assert.False(new TrashFolder(links.Roots).Restore(Vault, "alias/back.md").Ok);
        Assert.True(File.Exists(trashed));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void A_note_is_not_moved_to_the_trash_from_or_into_a_link_out_of_the_vault()
    {
        var trash = new TrashFolder(links.Roots);
        var note = LinkFixture.Write(Path.Combine(Root, "note.md"), "note");

        LinkFixture.LinkFolder(Path.Combine(Root, "alias"), links.Outside);
        Assert.False(trash.Trash(Vault, "alias/existing.md").Ok);

        LinkFixture.LinkFolder(Path.Combine(Root, TrashFolder.FolderName), links.Outside);
        Assert.False(trash.Trash(Vault, "note.md").Ok);

        Assert.True(File.Exists(note));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public async Task The_cleanup_deletes_nothing_behind_a_link_in_a_trash()
    {
        var old = LinkFixture.Write(Path.Combine(Root, TrashFolder.FolderName, "old.md"), "old");

        File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddDays(-100));
        File.SetLastWriteTimeUtc(links.OutsideFile, DateTime.UtcNow.AddDays(-100));
        LinkFixture.LinkFolder(Path.Combine(Root, TrashFolder.FolderName, "external"), links.Outside);
        LinkFixture.LinkFolder(Path.Combine(links.BacklogRoot, ".trash"), links.Outside);

        var result = await CleanTrashAsync();

        Assert.False(File.Exists(old));
        Assert.Equal(["vault/.trash/old.md"], result.Actions.Where(action => action.Deleted).Select(action => action.Target));
        Assert.Equal(["backlog/.trash"], result.Actions.Where(action => action.Error is not null).Select(action => action.Target));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public async Task Owned_files_are_not_written_through_a_link_out_of_the_vault()
    {
        var options = Options.Create(new McpOptions { Url = "http://127.0.0.1:1/mcp", Token = "synthetic" });

        LinkFixture.LinkFolder(Path.Combine(Root, ".codex"), links.Outside);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => new CodexConfigFile(options).EnsureAsync(Root, Vault, CancellationToken.None));
        links.AssertOutsideUntouched();
    }

    private Task<CleanerResult> CleanTrashAsync()
    {
        var context = new CleanupContext(Vault, new CleanupSettings { DryRun = false }, DateTimeOffset.UtcNow);

        return new TrashCleaner(links.Roots, links.Backlog).CleanAsync(context, CancellationToken.None);
    }

    public void Dispose() => links.Dispose();
}
