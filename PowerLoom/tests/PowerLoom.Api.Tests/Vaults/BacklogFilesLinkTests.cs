using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Api.Tests.Vaults;

public sealed class BacklogFilesLinkTests : IDisposable
{
    private const string Vault = LinkFixture.Vault;

    private readonly LinkFixture links = new();

    private BacklogFiles Files => links.Backlog;

    [Fact]
    public async Task A_folder_link_out_of_the_backlog_is_refused_for_every_access()
    {
        var none = CancellationToken.None;

        LinkFixture.LinkFolder(Path.Combine(links.BacklogRoot, "pbi", "alias"), links.Outside);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.ReadTextAsync(Vault, "pbi/alias/existing.md", none));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.WriteTextAsync(Vault, "pbi/alias/existing.md", "changed", none));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.WriteNoteAsync(Vault, "pbi/alias/existing.md", _ => "changed", none));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.WriteOnceAsync(Vault, "pbi/alias/new/deep.md", [1], none));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.ReadOrCreateAsync(Vault, "pbi/alias/new/deep.md", "changed", none));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Remove(Vault, "pbi/alias/existing.md"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.RemoveFolderExcept(Vault, "pbi/alias", []));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Exists(Vault, "pbi/alias/existing.md"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Move(Vault, "pbi/alias/existing.md", "pbi/taken.md"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Move(Vault, "pbi", "pbi/alias/moved"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.PathOf(Vault, "pbi/alias/existing.md"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.MoveToTrash(Vault, "pbi/alias/existing.md"));
        Assert.False(Files.Find(Vault, "pbi/alias").Ok);
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void A_trash_that_links_out_of_the_backlog_receives_nothing()
    {
        var note = LinkFixture.Write(Path.Combine(links.BacklogRoot, "chats", "note.md"), "note");

        LinkFixture.LinkFolder(Path.Combine(links.BacklogRoot, BacklogFiles.TrashFolderName), links.Outside);

        Assert.Throws<UnauthorizedAccessException>(() => Files.MoveToTrash(Vault, "chats/note.md"));
        Assert.True(File.Exists(note));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void Removing_a_folder_removes_a_link_inside_it_but_not_what_it_points_to()
    {
        LinkFixture.Write(Path.Combine(links.BacklogRoot, "removable", "note.md"), "note");
        LinkFixture.LinkFolder(Path.Combine(links.BacklogRoot, "removable", "deep", "external"), links.Outside);

        Files.RemoveFolderExcept(Vault, "removable", []);

        Assert.False(Directory.Exists(Path.Combine(links.BacklogRoot, "removable")));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void Removing_a_folder_keeps_the_named_notes_and_what_a_kept_link_points_to()
    {
        var kept = LinkFixture.Write(Path.Combine(links.BacklogRoot, "removable", "kept", "note.md"), "kept");

        LinkFixture.LinkFolder(Path.Combine(links.BacklogRoot, "removable", "external"), links.Outside);

        Files.RemoveFolderExcept(Vault, "removable", ["removable/kept"]);

        Assert.True(File.Exists(kept));
        Assert.False(Directory.Exists(Path.Combine(links.BacklogRoot, "removable", "external")));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public void Replacing_a_trashed_folder_leaves_the_target_of_a_link_in_the_old_copy()
    {
        var trash = Path.Combine(links.BacklogRoot, BacklogFiles.TrashFolderName);

        LinkFixture.LinkFolder(Path.Combine(trash, "pbi", "external"), links.Outside);
        LinkFixture.Write(Path.Combine(links.BacklogRoot, "pbi", "note.md"), "new");

        Files.MoveToTrash(Vault, "pbi");

        Assert.Equal("new", File.ReadAllText(Path.Combine(trash, "pbi", "note.md")));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public async Task Normal_paths_and_links_that_stay_inside_work_and_removing_a_link_keeps_its_target()
    {
        var alias = Path.Combine(links.BacklogRoot, "alias");

        await Files.WriteTextAsync(Vault, "pbi/note.md", "original", CancellationToken.None);
        LinkFixture.LinkFolder(alias, Path.Combine(links.BacklogRoot, "pbi"));

        Assert.Equal("original", await Files.ReadTextAsync(Vault, "alias/note.md", CancellationToken.None));
        Files.RemoveFolderExcept(Vault, "alias", []);
        Assert.False(Directory.Exists(alias));
        Assert.Equal("original", await Files.ReadTextAsync(Vault, "pbi/note.md", CancellationToken.None));
    }

    public void Dispose() => links.Dispose();
}
