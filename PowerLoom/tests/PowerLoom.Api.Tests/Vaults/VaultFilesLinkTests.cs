using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Api.Tests.Vaults;

public sealed class VaultFilesLinkTests : IDisposable
{
    private const string Vault = LinkFixture.Vault;

    private readonly LinkFixture links = new();

    private VaultFiles Files => links.Files;

    [Theory]
    [InlineData("project/alias/existing.md")]
    [InlineData("project/alias/new/deep.md")]
    public async Task A_folder_link_out_of_the_vault_is_refused_for_every_access(string path)
    {
        LinkFixture.LinkFolder(Path.Combine(links.VaultRoot, "project", "alias"), links.Outside);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.ReadTextAsync(Vault, path, CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.WriteTextAsync(Vault, path, "changed", CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.LockAsync(Vault, path, CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.TryCreateTextAsync(Vault, path, "changed", CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.LockAllAsync(Vault, [path], CancellationToken.None));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Exists(Vault, path));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Delete(Vault, path));
        Assert.Throws<UnauthorizedAccessException>(() => Files.EnsureFolderOf(Vault, path));
        Assert.Throws<UnauthorizedAccessException>(() => Files.FolderOfExists(Vault, path));
        Assert.Throws<UnauthorizedAccessException>(() => Files.FilesIn(Vault, "project/alias"));
        Assert.Throws<UnauthorizedAccessException>(() => Files.DeleteFolderIfEmpty(Vault, "project/alias"));
        Files.DeleteLockFile(Vault, path);
        links.AssertOutsideUntouched();
    }

    [Fact]
    public async Task A_file_link_out_of_the_vault_is_refused()
    {
        if (!LinkFixture.TryLinkFile(Path.Combine(links.VaultRoot, "alias.md"), links.OutsideFile))
        {
            return;
        }

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.ReadTextAsync(Vault, "alias.md", CancellationToken.None));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.WriteTextAsync(Vault, "alias.md", "changed", CancellationToken.None));
        Assert.Throws<UnauthorizedAccessException>(() => Files.Exists(Vault, "alias.md"));
        links.AssertOutsideUntouched();
    }

    [Fact]
    public async Task A_lock_file_that_links_out_of_the_vault_is_refused()
    {
        if (!LinkFixture.TryLinkFile(Path.Combine(links.VaultRoot, ".note.md.lock"), links.OutsideFile))
        {
            return;
        }

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Files.LockAsync(Vault, "note.md", CancellationToken.None));
    }

    [Fact]
    public async Task Normal_paths_and_links_that_stay_inside_work()
    {
        await Files.WriteTextAsync(Vault, "project/note.md", "original", CancellationToken.None);
        LinkFixture.LinkFolder(Path.Combine(links.VaultRoot, "alias"), Path.Combine(links.VaultRoot, "project"));

        await Files.WriteTextAsync(Vault, "alias/new/deep.md", "through the link", CancellationToken.None);
        using var held = await Files.LockAsync(Vault, "alias/note.md", CancellationToken.None);

        Assert.NotNull(held);
        Assert.True(Files.Exists(Vault, "alias/note.md"));
        Assert.Equal("original", await Files.ReadTextAsync(Vault, "alias/note.md", CancellationToken.None));
        Assert.Equal("through the link", await Files.ReadTextAsync(Vault, "project/new/deep.md", CancellationToken.None));
    }

    public void Dispose() => links.Dispose();
}
