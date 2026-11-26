using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Api.Tests.Vaults;

public sealed class ContainedPathTests : IDisposable
{
    private readonly LinkFixture links = new();

    private string Root => links.VaultRoot;

    [Theory]
    [InlineData("")]
    [InlineData(".")]
    [InlineData("..")]
    [InlineData("project/../..")]
    [InlineData("../outside/existing.md")]
    public void A_path_spelled_outside_the_folder_or_naming_it_is_refused(string path)
    {
        Assert.False(ContainedPath.Find(Root, path).Ok);
    }

    [Fact]
    public void An_absolute_path_elsewhere_is_refused()
    {
        Assert.False(ContainedPath.Find(Root, links.OutsideFile).Ok);
    }

    [Fact]
    public void A_missing_path_inside_is_allowed()
    {
        var found = ContainedPath.Find(Root, "new/deep/note.md");

        Assert.Equal(Path.Combine(Root, "new", "deep", "note.md"), found.Value);
    }

    [Fact]
    public void A_chain_of_links_that_ends_outside_is_refused()
    {
        LinkFixture.LinkFolder(Path.Combine(Root, "second"), links.Outside);
        LinkFixture.LinkFolder(Path.Combine(Root, "first"), Path.Combine(Root, "second"));

        Assert.False(ContainedPath.Find(Root, "first/existing.md").Ok);
    }

    [Fact]
    public void A_dangling_link_is_refused_wherever_it_pointed()
    {
        var target = Directory.CreateDirectory(Path.Combine(Root, "gone")).FullName;

        LinkFixture.LinkFolder(Path.Combine(Root, "dangling"), target);
        Directory.Delete(target);

        Assert.False(ContainedPath.Find(Root, "dangling").Ok);
        Assert.False(ContainedPath.Find(Root, "dangling/note.md").Ok);
    }

    [Theory]
    [InlineData(40, true)]
    [InlineData(41, false)]
    public void Only_so_many_links_are_followed_in_one_lookup(int links, bool allowed)
    {
        LinkFixture.LinkFolder(Path.Combine(Root, "s"), Root);

        var path = string.Join('/', Enumerable.Repeat("s", links).Append("note.md"));

        Assert.Equal(allowed, ContainedPath.Find(Root, path).Ok);
    }

    [Fact]
    public void A_link_to_the_folder_itself_is_refused()
    {
        LinkFixture.LinkFolder(Path.Combine(Root, "project", "root-alias"), Root);

        Assert.False(ContainedPath.Find(Root, "project/root-alias").Ok);
    }

    [Fact]
    public void A_folder_that_is_itself_a_link_gives_access_to_its_content()
    {
        var alias = Path.Combine(Path.GetDirectoryName(Root)!, "alias");

        LinkFixture.Write(Path.Combine(Root, "note.md"), "note");
        LinkFixture.LinkFolder(alias, Root);

        Assert.True(ContainedPath.Find(alias, "note.md").Ok);
    }

    [Fact]
    public void A_relative_file_link_is_followed_from_its_own_folder()
    {
        LinkFixture.Write(Path.Combine(Root, "notes", "note.md"), "note");

        if (!LinkFixture.TryLinkFile(Path.Combine(Root, "project", "inside.md"), "../notes/note.md"))
        {
            return;
        }

        LinkFixture.TryLinkFile(Path.Combine(Root, "project", "outside.md"), "../../../outside/existing.md");

        Assert.True(ContainedPath.Find(Root, "project/inside.md").Ok);
        Assert.False(ContainedPath.Find(Root, "project/outside.md").Ok);
    }

    // On Linux the `..` after a folder link climbs from the link's target, not from where the link is.
    [Fact]
    public void A_link_target_that_climbs_after_another_link_is_followed_as_the_system_does()
    {
        Directory.CreateDirectory(Path.Combine(links.Outside, "child"));
        LinkFixture.Write(Path.Combine(Root, "existing.md"), "inside");
        LinkFixture.LinkFolder(Path.Combine(Root, "hop"), Path.Combine(links.Outside, "child"));

        if (!LinkFixture.TryLinkFile(Path.Combine(Root, "sneaky.md"), "hop/../existing.md"))
        {
            return;
        }

        Assert.Equal(OperatingSystem.IsWindows(), ContainedPath.Find(Root, "sneaky.md").Ok);
    }

    public void Dispose() => links.Dispose();
}
