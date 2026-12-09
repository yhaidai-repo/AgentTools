using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Vaults.Trash;
using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Api.Tests.Cleanup;

[Collection(PowerLoomCollection.Name)]
public sealed class TrashStampTests(PowerLoomHost host)
{
    private static readonly DateTime LongAgo = DateTime.UtcNow.AddDays(-100);

    [Fact]
    public async Task A_note_last_written_long_ago_survives_the_cleanup_the_day_it_is_trashed()
    {
        var path = $"trash-stamp/note-{Guid.NewGuid():N}.md";
        var file = Path.Combine(host.VaultRoot, path);

        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, "old");
        File.SetLastWriteTimeUtc(file, LongAgo);

        var trashed = host.Host.Services.GetRequiredService<TrashFolder>().Trash(PowerLoomHost.Vault, path);

        await CleanTrashAsync();

        Assert.True(trashed.Ok);
        Assert.True(File.Exists(Path.Combine(host.VaultRoot, ".trash", path)));
    }

    [Fact]
    public async Task A_backlog_folder_last_written_long_ago_survives_the_cleanup_the_day_it_is_trashed()
    {
        var folder = $"pbi/trash-stamp-{Guid.NewGuid():N}";
        var file = Path.Combine(host.BacklogRoot, PowerLoomHost.Vault, folder, "PBI.md");

        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, "old");
        File.SetLastWriteTimeUtc(file, LongAgo);

        host.Host.Services.GetRequiredService<BacklogFiles>().MoveToTrash(PowerLoomHost.Vault, folder);

        await CleanTrashAsync();

        Assert.True(File.Exists(Path.Combine(host.BacklogRoot, PowerLoomHost.Vault, ".trash", folder, "PBI.md")));
    }

    private async Task CleanTrashAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var context = new CleanupContext(PowerLoomHost.Vault, new CleanupSettings { DryRun = false, TrashDays = 90 }, DateTimeOffset.UtcNow);
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().Single(candidate => candidate is TrashCleaner);

        await cleaner.CleanAsync(context, CancellationToken.None);
    }
}
