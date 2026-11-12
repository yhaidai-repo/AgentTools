using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Infrastructure.Backlog.Moving;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Backlog;

[Collection(PowerLoomCollection.Name)]
public sealed class BacklogTreeMoveTests(PowerLoomHost host)
{
    // The layout of stage 1: every work item flat under pbi/, tasks and results under tasks/, uploads under attachments/.
    [Fact]
    public async Task Notes_of_the_old_layout_move_into_the_tree_with_their_bytes_and_a_second_run_moves_nothing()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var old = await SeedOldLayoutAsync(seed, db);
        var note = Utf8WithBomAndCrLf("# Parent\r\n\r\nnote ü ✓\r\n\r\n## Notes\r\nKeep this.\r\n");
        var parent = seed.ParentFolder;
        var childFolder = $"{parent}/pbi/PBI-{seed.Child}-child";

        seed.Write($"{parent}/PBI-{seed.Parent}.md", note);
        seed.Write(".git/HEAD", "ref: refs/heads/main\n");

        var mover = scope.ServiceProvider.GetRequiredService<BacklogTreeMover>();
        var first = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var second = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(note, seed.Read($"{parent}/PBI-{seed.Parent}.md"));
        Assert.True(seed.Exists($"{childFolder}/PBI-{seed.Child}.md"));
        Assert.True(seed.Exists($"{childFolder}/management/RT-{seed.Child}-001.md"));
        Assert.True(seed.Exists($"{childFolder}/pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md"));
        Assert.True(seed.Exists($"{parent}/management/RT-{seed.Parent}-001.md"));
        Assert.True(seed.Exists($"{parent}/management/RT-{seed.Parent}-001/RUN-{old.RunId}/result.md"));
        Assert.True(seed.Exists($"{parent}/management/RESULT-{old.OrphanId}/result.md"));
        Assert.True(seed.Exists($"{parent}/management/RT-{seed.Parent}-001/attachments/ATT-{old.TaskUpload}-ids.csv"));
        Assert.True(seed.Exists($"{parent}/attachments/ATT-{old.PbiUpload}-spec.pdf"));
        Assert.True(seed.Exists($"{parent}/flows/{seed.FlowId}/{seed.ExecutionId}/RT-{seed.Parent}-002.md"));
        Assert.True(seed.Exists($"{parent}/items/HT-{seed.Parent}-001.md"));
        Assert.True(seed.Exists($"{parent}/questions/Q-{seed.Parent}-001.md"));
        Assert.False(seed.Exists($"{parent}/tasks/RT-{seed.Parent}-001.md"));
        Assert.False(seed.Exists($"pbi/PBI-{seed.Child}-child"));
        Assert.Equal("ref: refs/heads/main\n", Encoding.UTF8.GetString(seed.Read(".git/HEAD")));
        Assert.True(seed.Exists($"{parent}/by-hand.md"));
        Assert.True(first.Moved > 0);
        Assert.Empty(first.Skipped);
        Assert.Equal(0, second.Moved);
        Assert.Empty(second.Skipped);
        Assert.All(await StoredPathsAsync(db, seed.Vault), path => Assert.True(seed.Exists(path), path));
    }

    [Fact]
    public async Task A_note_whose_place_is_taken_stays_and_is_reported_and_nothing_is_overwritten()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"RT-{seed.Parent}-003";

        db.WorkItems.Add(seed.Pbi(seed.Parent, "parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/tasks/{task}.md"));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");
        seed.Write($"{seed.ParentFolder}/tasks/{task}.md", "the old note");
        seed.Write($"{seed.ParentFolder}/management/{task}.md", "somebody else's file");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(0, report.Moved);
        Assert.Single(report.Skipped, skip => skip.Reason.Contains("is taken"));
        Assert.Equal("the old note", Encoding.UTF8.GetString(seed.Read($"{seed.ParentFolder}/tasks/{task}.md")));
        Assert.Equal("somebody else's file", Encoding.UTF8.GetString(seed.Read($"{seed.ParentFolder}/management/{task}.md")));
        Assert.Equal($"{seed.ParentFolder}/tasks/{task}.md", await db.LocalItems.Where(item => item.Id == task).Select(item => item.VaultPath).SingleAsync());
    }

    [Fact]
    public async Task A_target_that_cannot_be_created_is_refused_and_the_rest_still_moves()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var fine = $"RT-{seed.Parent}-004";

        db.WorkItems.Add(seed.Pbi(seed.Parent, "parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        db.LocalItems.AddRange(seed.Item("con", seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/tasks/con.md"), seed.Item(fine, seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/tasks/{fine}.md"));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");
        seed.Write($"{seed.ParentFolder}/tasks/con.md", "reserved on Windows");
        seed.Write($"{seed.ParentFolder}/tasks/{fine}.md", "fine");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(1, report.Moved);
        Assert.Contains(report.Skipped, skip => skip.Reason.Contains("reserved device name"));
        Assert.True(seed.Exists($"{seed.ParentFolder}/tasks/con.md"));
        Assert.True(seed.Exists($"{seed.ParentFolder}/management/{fine}.md"));
    }

    [Fact]
    public async Task A_vault_with_nothing_to_move_is_left_alone()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(seed.Pbi(seed.Parent, "parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(0, report.Moved);
        Assert.Empty(report.Skipped);
        Assert.Single(seed.Files());
    }

    [Fact]
    public async Task The_notes_a_render_writes_after_the_move_are_where_the_move_put_them()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await SeedOldLayoutAsync(seed, db);
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# Parent\n\n## Notes\nKeep this.\n");
        await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        var before = await StoredPathsAsync(db, seed.Vault);
        using var next = host.Host.Services.CreateScope();
        var renderer = next.ServiceProvider.GetRequiredService<PbiNotesRenderer>();

        foreach (var adoId in new[] { seed.Parent, seed.Child, seed.Grandchild })
            await renderer.RenderAsync(adoId, CancellationToken.None);

        Assert.Equal(before, await StoredPathsAsync(db, seed.Vault));
        Assert.DoesNotContain(seed.Files(), file => file.Contains("/tasks/"));
        Assert.Contains("Keep this.", Encoding.UTF8.GetString(seed.Read($"{seed.ParentFolder}/PBI-{seed.Parent}.md")));
        Assert.All(before, path => Assert.True(seed.Exists(path), path));
    }

    private static byte[] Utf8WithBomAndCrLf(string text) => [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(text)];

    private static async Task<List<string>> StoredPathsAsync(PowerLoomDbContext db, string vault)
    {
        var pbis = await db.WorkItems.AsNoTracking().Where(row => row.Vault == vault && row.VaultPath != null).Select(row => row.VaultPath!).ToListAsync();
        var items = await db.LocalItems.AsNoTracking().Where(row => row.Vault == vault && row.VaultPath != null).Select(row => row.VaultPath!).ToListAsync();
        var uploads = await db.Attachments.AsNoTracking().Where(row => row.VaultPath != null && row.PbiId != null && db.WorkItems.Any(pbi => pbi.AdoId == row.PbiId && pbi.Vault == vault)).Select(row => row.VaultPath!).ToListAsync();

        return pbis.Concat(items).Concat(uploads).Order().ToList();
    }

    private static async Task<OldLayout> SeedOldLayoutAsync(BacklogSeed seed, PowerLoomDbContext db)
    {
        var parent = seed.ParentFolder;
        var task = $"RT-{seed.Parent}-001";

        db.WorkItems.AddRange(
            seed.Pbi(seed.Parent, "Parent", $"{parent}/PBI-{seed.Parent}.md"),
            seed.Pbi(seed.Child, "Child", $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", seed.Parent),
            seed.Pbi(seed.Grandchild, "Grandchild", $"pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md", seed.Child));
        await db.SaveChangesAsync();
        await seed.AddExecutionAsync(db);

        db.LocalItems.AddRange(
            seed.Item(task, seed.Parent, ItemKinds.Research, $"{parent}/tasks/{task}.md"),
            seed.Item($"RT-{seed.Parent}-002", seed.Parent, ItemKinds.Implement, $"{parent}/tasks/RT-{seed.Parent}-002.md", $$"""{"flowExecutionId":"{{seed.ExecutionId}}"}"""),
            seed.Item($"HT-{seed.Parent}-001", seed.Parent, ItemKinds.Human, $"{parent}/tasks/HT-{seed.Parent}-001.md"),
            seed.Item($"Q-{seed.Parent}-001", seed.Parent, ItemKinds.Question, $"{parent}/questions/Q-{seed.Parent}-001.md"),
            seed.Item($"RT-{seed.Child}-001", seed.Child, ItemKinds.Research, $"pbi/PBI-{seed.Child}-child/tasks/RT-{seed.Child}-001.md"));
        await db.SaveChangesAsync();

        var runId = await seed.RunAsync(db, seed.Parent, task);
        var orphan = seed.Result(seed.Parent, null, null);
        var forTask = seed.Upload(seed.Parent, task, "ids.csv");
        var forPbi = seed.Upload(seed.Parent, null, "spec.pdf");

        db.RunResults.AddRange(seed.Result(seed.Parent, task, runId), orphan);
        db.Attachments.AddRange(forTask, forPbi);
        await db.SaveChangesAsync();
        forTask.VaultPath = $"{parent}/attachments/ATT-{forTask.Id}-ids.csv";
        forPbi.VaultPath = $"{parent}/attachments/ATT-{forPbi.Id}-spec.pdf";
        await db.SaveChangesAsync();

        var old = new OldLayout(runId, orphan.Id, forTask.Id, forPbi.Id);

        WriteOldLayoutFiles(seed, old);

        return old;
    }

    private static void WriteOldLayoutFiles(BacklogSeed seed, OldLayout old)
    {
        var parent = seed.ParentFolder;

        seed.Write($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", "# Child");
        seed.Write($"pbi/PBI-{seed.Child}-child/tasks/RT-{seed.Child}-001.md", "child task");
        seed.Write($"pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md", "# Grandchild");
        seed.Write($"{parent}/PBI-{seed.Parent}.md", "# Parent");
        seed.Write($"{parent}/by-hand.md", "somebody's own file in the folder");
        seed.Write($"{parent}/tasks/RT-{seed.Parent}-001.md", "task");
        seed.Write($"{parent}/tasks/RT-{seed.Parent}-002.md", "flow task");
        seed.Write($"{parent}/tasks/HT-{seed.Parent}-001.md", "human task");
        seed.Write($"{parent}/questions/Q-{seed.Parent}-001.md", "question");
        seed.Write($"{parent}/tasks/RT-{seed.Parent}-001/RUN-{old.RunId}.md", "result of the run");
        seed.Write($"{parent}/tasks/RESULT-{old.OrphanId}.md", "result of a deleted run and task");
        seed.Write($"{parent}/attachments/ATT-{old.TaskUpload}-ids.csv", "1,2");
        seed.Write($"{parent}/attachments/ATT-{old.PbiUpload}-spec.pdf", "1,2");
    }

    private sealed record OldLayout(long RunId, int OrphanId, int TaskUpload, int PbiUpload);
}
