using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Pbis.Delete;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Moving;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Backlog;

// What the move and the renders do when something goes wrong in the middle: a crash, a backlog that is not mounted, a failing
// step, a parent loop, long titles, a delete. In each, no note is lost and the database never points at a note that is not there.
[Collection(PowerLoomCollection.Name)]
public sealed class BacklogTreeRecoveryTests(PowerLoomHost host)
{
    private static readonly byte[] ChildNote = [.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes("# Child ü ✓\r\n\r\n## Notes\r\nmine\r\n")];

    [Fact]
    public async Task A_move_that_crashed_after_the_folder_was_moved_is_finished_by_the_next_run_and_the_note_is_still_the_users()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var mover = await SeedChainAsync(seed, scope);
        var nested = $"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child";

        Directory.CreateDirectory(Path.Combine(seed.Root, seed.ParentFolder, "pbi"));
        Directory.Move(Path.Combine(seed.Root, $"pbi/PBI-{seed.Child}-child"), Path.Combine(seed.Root, nested));

        var second = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var third = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        foreach (var id in new[] { seed.Parent, seed.Child, seed.Grandchild })
            await RenderAsync(id);

        Assert.True(second.Moved > 0);
        Assert.Equal(0, third.Moved);
        Assert.Equal($"{nested}/PBI-{seed.Child}.md", await PbiPathAsync(seed.Child));
        Assert.Equal($"{nested}/pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md", await PbiPathAsync(seed.Grandchild));
        Assert.Contains("mine", Encoding.UTF8.GetString(seed.Read($"{nested}/PBI-{seed.Child}.md")));
        Assert.False(seed.Exists($"pbi/PBI-{seed.Child}-child"));
        Assert.DoesNotContain(seed.Files(), file => file.EndsWith("PBI-" + seed.Child + ".md") && file != $"{nested}/PBI-{seed.Child}.md");
    }

    [Fact]
    public async Task An_upload_whose_file_was_moved_but_whose_path_was_not_gets_its_path_rewritten()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"RT-{seed.Parent}-001";

        db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/management/{task}.md"));
        var upload = seed.Upload(seed.Parent, task, "ids.csv");

        db.Attachments.Add(upload);
        await db.SaveChangesAsync();
        upload.VaultPath = $"{seed.ParentFolder}/attachments/ATT-{upload.Id}-ids.csv";
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");
        seed.Write($"{seed.ParentFolder}/management/{task}.md", "task");
        seed.Write($"{seed.ParentFolder}/management/{task}/attachments/ATT-{upload.Id}-ids.csv", "1,2");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(1, report.Moved);
        Assert.Equal($"{seed.ParentFolder}/management/{task}/attachments/ATT-{upload.Id}-ids.csv", await db.Attachments.AsNoTracking().Where(row => row.Id == upload.Id).Select(row => row.VaultPath).SingleAsync());
    }

    [Fact]
    public async Task A_backlog_that_is_not_mounted_is_not_moved_into_or_written_to_and_works_when_it_comes_back()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var mover = await SeedChainAsync(seed, scope);
        var before = await StoredPathsAsync(seed);
        var contents = Directory.GetFiles(seed.Root, "*", SearchOption.AllDirectories).ToDictionary(file => Path.GetRelativePath(seed.Root, file), File.ReadAllBytes);

        Directory.Delete(seed.Root, recursive: true);

        var report = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        await RenderAsync(seed.Child);
        await RenderAsync(seed.Parent);

        Assert.Equal(0, report.Moved);
        Assert.Contains("not be mounted", Assert.Single(report.Skipped).Reason);
        Assert.Equal(before, await StoredPathsAsync(seed));
        Assert.False(Directory.Exists(seed.Root), "no fresh notes over a missing backlog");

        foreach (var (relative, bytes) in contents)
            seed.Write(relative, bytes);

        var back = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.True(back.Moved > 0);
        Assert.Equal(ChildNote, seed.Read($"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"));
    }

    [Fact]
    public async Task A_folder_that_is_not_on_disk_is_left_alone_and_its_stored_path_is_not_rewritten()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.AddRange(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), seed.Pbi(seed.Child, "Child", $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", seed.Parent));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(0, report.Moved);
        Assert.Contains(report.Skipped, skip => skip.Reason.Contains("not on disk"));
        Assert.Equal($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", await PbiPathAsync(seed.Child));
    }

    [Fact]
    public async Task Parents_that_loop_are_refused_in_the_plan_and_the_rest_of_the_vault_still_moves()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.AddRange(
            seed.Pbi(seed.Parent, "A", $"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md"),
            seed.Pbi(seed.Child, "B", $"pbi/PBI-{seed.Child}-b/PBI-{seed.Child}.md", seed.Parent),
            seed.Pbi(seed.Grandchild, "Y", $"pbi/PBI-{seed.Grandchild}-y/PBI-{seed.Grandchild}.md"),
            seed.Pbi(seed.Other, "X", $"pbi/PBI-{seed.Other}-x/PBI-{seed.Other}.md", seed.Grandchild));
        await db.SaveChangesAsync();
        await db.WorkItems.Where(row => row.AdoId == seed.Parent).ExecuteUpdateAsync(set => set.SetProperty(row => row.ParentId, seed.Child));

        foreach (var (id, slug) in new[] { (seed.Parent, "a"), (seed.Child, "b"), (seed.Grandchild, "y"), (seed.Other, "x") })
            seed.Write($"pbi/PBI-{id}-{slug}/PBI-{id}.md", slug);

        var mover = scope.ServiceProvider.GetRequiredService<BacklogTreeMover>();
        var first = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var second = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Contains(first.Skipped, skip => skip.Reason.Contains("loop of parents"));
        Assert.True(seed.Exists($"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md") && seed.Exists($"pbi/PBI-{seed.Child}-b/PBI-{seed.Child}.md"), "both work items of the loop stay where they are");
        Assert.True(seed.Exists($"pbi/PBI-{seed.Grandchild}-y/pbi/PBI-{seed.Other}-x/PBI-{seed.Other}.md"), "an unrelated child still moves under its parent");
        Assert.Equal(0, second.Moved);
        Assert.Contains(seed.Files(), file => file.EndsWith($"PBI-{seed.Parent}.md"));
        Assert.Contains(seed.Files(), file => file.EndsWith($"PBI-{seed.Child}.md"));
    }

    [Fact]
    public async Task A_folder_that_cannot_be_moved_is_left_and_logged_while_the_steps_that_do_not_depend_on_it_still_run()
    {
        if (!OperatingSystem.IsWindows())
            return;

        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var mover = await SeedChainAsync(seed, scope);
        var locked = Path.Combine(seed.Root, $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md");
        var task = $"RT-{seed.Parent}-001";
        BacklogMoveReportHolder first;

        using (new FileStream(locked, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            first = new BacklogMoveReportHolder(await mover.MoveAsync(seed.Vault, CancellationToken.None));
        }

        Assert.True(first.Report.Moved > 0, "the parent's own task moved though the child's folder could not");
        Assert.True(seed.Exists($"{seed.ParentFolder}/management/{task}.md"));
        Assert.Equal($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", await PbiPathAsync(seed.Child));

        var next = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.True(next.Moved > 0);
        Assert.Equal(ChildNote, seed.Read($"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"));
    }

    [Fact]
    public async Task Read_only_files_move_with_their_attributes()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var mover = await SeedChainAsync(seed, scope);
        var task = Path.Combine(seed.Root, seed.ParentFolder, "tasks", $"RT-{seed.Parent}-001.md");

        File.SetAttributes(task, FileAttributes.ReadOnly);
        File.SetAttributes(Path.Combine(seed.Root, $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"), FileAttributes.ReadOnly);

        var report = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Empty(report.Skipped);
        Assert.True(seed.Exists($"{seed.ParentFolder}/management/RT-{seed.Parent}-001.md"));
        Assert.True(seed.Exists($"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"));

        foreach (var file in Directory.GetFiles(seed.Root, "*", SearchOption.AllDirectories))
            File.SetAttributes(file, FileAttributes.Normal);
    }

    [Fact]
    public async Task A_result_note_the_old_layout_left_in_a_task_folder_that_moved_first_is_converted_not_left_behind()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"RT-{seed.Parent}-001";

        db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/management/{task}.md"));
        await db.SaveChangesAsync();

        var runId = await seed.RunAsync(db, seed.Parent, task);

        db.RunResults.Add(seed.Result(seed.Parent, task, runId));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# parent");
        seed.Write($"{seed.ParentFolder}/management/{task}.md", "task");
        seed.Write($"{seed.ParentFolder}/management/{task}/RUN-{runId}.md", "the user's words\n\n## Notes\nmine\n");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(1, report.Moved);
        Assert.Contains("mine", Encoding.UTF8.GetString(seed.Read($"{seed.ParentFolder}/management/{task}/RUN-{runId}/result.md")));
        Assert.False(seed.Exists($"{seed.ParentFolder}/management/{task}/RUN-{runId}.md"));
    }

    [Fact]
    public async Task Long_titles_three_levels_deep_render_with_their_uploads_and_keep_their_folders()
    {
        var seed = new BacklogSeed(host);
        var title = "Implement the patient eligibility verification retry for Medicaid payers";
        PowerLoom.Persistence.Entities.Attachment upload;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.AddRange(seed.Pbi(seed.Parent, title), seed.Pbi(seed.Child, title + " child", null, seed.Parent), seed.Pbi(seed.Grandchild, "Bug: retry fails", null, seed.Child));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item($"RT-{seed.Grandchild}-001", seed.Grandchild, ItemKinds.Research));
            await db.SaveChangesAsync();
            upload = seed.Upload(seed.Grandchild, $"RT-{seed.Grandchild}-001", "Screenshot of the eligibility response from the payer portal 2026-11-12.png");
            db.Attachments.Add(upload);
            await db.SaveChangesAsync();
        }

        foreach (var id in new[] { seed.Parent, seed.Child, seed.Grandchild })
            await RenderAsync(id);

        var folders = new[] { await PbiPathAsync(seed.Parent), await PbiPathAsync(seed.Child), await PbiPathAsync(seed.Grandchild) };
        var uploadPath = await UploadPathAsync(upload.Id);

        Assert.All(folders, path => Assert.True(path is not null && seed.Exists(path), path));
        Assert.True(uploadPath is not null && seed.Exists(uploadPath), uploadPath);
        Assert.True(BacklogTree.Check(uploadPath!).Ok);

        await RenderAsync(seed.Parent);

        Assert.Equal(folders, new[] { await PbiPathAsync(seed.Parent), await PbiPathAsync(seed.Child), await PbiPathAsync(seed.Grandchild) });
    }

    [Fact]
    public async Task A_work_item_whose_place_cannot_be_worked_out_keeps_the_valid_path_it_has()
    {
        var seed = new BacklogSeed(host);
        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.AddRange(seed.Pbi(seed.Parent, "A", $"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md"), seed.Pbi(seed.Child, "B", $"pbi/PBI-{seed.Child}-b/PBI-{seed.Child}.md", seed.Parent));
            await db.SaveChangesAsync();
            await db.WorkItems.Where(row => row.AdoId == seed.Parent).ExecuteUpdateAsync(set => set.SetProperty(row => row.ParentId, seed.Child));
        }

        seed.Write($"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md", "a");
        seed.Write($"pbi/PBI-{seed.Child}-b/PBI-{seed.Child}.md", "b");
        await RenderAsync(seed.Parent);

        Assert.Equal($"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md", await PbiPathAsync(seed.Parent));
        Assert.True(seed.Exists($"pbi/PBI-{seed.Parent}-a/PBI-{seed.Parent}.md"));
    }

    [Fact]
    public async Task Deleting_a_parent_keeps_the_notes_of_a_child_that_is_still_in_powerloom_and_removes_the_rest()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var childNote = $"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md";

        db.WorkItems.AddRange(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), seed.Pbi(seed.Child, "Child", childNote, null));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "parent");
        seed.Write($"{seed.ParentFolder}/management/RT-1.md", "a task of the parent");
        seed.Write(childNote, "# Child\n\n## Notes\nthe user's only copy\n");

        var deleted = await PbiDeletion.DeleteAsync(db, seed.Parent, CancellationToken.None);

        await PbiDeletedHandler.Handle(new PbiDeleted(seed.Vault, seed.Parent, $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), scope.ServiceProvider.GetRequiredService<BacklogFiles>(), scope.ServiceProvider.GetRequiredService<PbiNoteWriter>(), scope.ServiceProvider.GetRequiredService<BacklogRootCheck>(), db, NullLogger<PbiDeleted>.Instance, CancellationToken.None);

        Assert.True(deleted.Ok);
        Assert.Contains("the user's only copy", Encoding.UTF8.GetString(seed.Read(childNote)));
        Assert.False(seed.Exists($"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        Assert.False(seed.Exists($"{seed.ParentFolder}/management"));

        await RenderAsync(seed.Child);

        Assert.Equal($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", await PbiPathAsync(seed.Child));
        Assert.True(seed.Exists($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"));
        Assert.Contains("the user's only copy", Encoding.UTF8.GetString(seed.Read($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md")));
        Assert.False(seed.Exists(seed.ParentFolder), "the deleted parent's folder is gone once the child has left it");
    }

    [Fact]
    public async Task Renders_wait_for_the_move_at_start_and_a_path_with_a_drive_is_not_a_path_in_a_vault()
    {
        using var scope = host.Host.Services.CreateScope();
        var gate = new BacklogMoveGate();
        var check = new BacklogRootCheck(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), scope.ServiceProvider.GetRequiredService<BacklogFiles>(), gate);
        var waiting = check.ForWritingAsync(PowerLoomHost.Vault, CancellationToken.None);

        await Task.Delay(100);

        Assert.False(waiting.IsCompleted);

        gate.Open();

        Assert.True((await waiting).Ok);
        Assert.False(VaultPath.Parse("C:/Windows/x.md").Ok);
        Assert.False(VaultPath.Parse("c:\\x").Ok);
        Assert.False(VaultPath.Parse("a/../b").Ok);
        Assert.True(VaultPath.Parse("a/b.md").Ok);
    }

    private async Task<BacklogTreeMover> SeedChainAsync(BacklogSeed seed, IServiceScope scope)
    {
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var task = $"RT-{seed.Parent}-001";

        db.WorkItems.AddRange(
            seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"),
            seed.Pbi(seed.Child, "Child", $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", seed.Parent),
            seed.Pbi(seed.Grandchild, "Grandchild", $"pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md", seed.Child));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, $"{seed.ParentFolder}/tasks/{task}.md"));
        await db.SaveChangesAsync();

        var runId = await seed.RunAsync(db, seed.Parent, task);

        db.RunResults.Add(seed.Result(seed.Parent, task, runId));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "# Parent\n\n## Notes\nparent notes\n");
        seed.Write($"{seed.ParentFolder}/tasks/{task}.md", "task\n\n## Notes\ntask notes\n");
        seed.Write($"{seed.ParentFolder}/tasks/{task}/RUN-{runId}.md", "old result\n\n## Notes\nresult notes\n");
        seed.Write($"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", ChildNote);
        seed.Write($"pbi/PBI-{seed.Grandchild}-grandchild/PBI-{seed.Grandchild}.md", "# Grandchild\n\n## Notes\ngc notes\n");

        return scope.ServiceProvider.GetRequiredService<BacklogTreeMover>();
    }

    private async Task RenderAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PbiNotesRenderer>().RenderAsync(adoId, CancellationToken.None);
    }

    private async Task<string?> PbiPathAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.VaultPath).SingleAsync();
    }

    private async Task<string?> UploadPathAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Attachments.AsNoTracking().Where(row => row.Id == id).Select(row => row.VaultPath).SingleAsync();
    }

    private async Task<List<string>> StoredPathsAsync(BacklogSeed seed)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var pbis = await db.WorkItems.AsNoTracking().Where(row => row.Vault == seed.Vault && row.VaultPath != null).Select(row => row.VaultPath!).ToListAsync();
        var items = await db.LocalItems.AsNoTracking().Where(row => row.Vault == seed.Vault && row.VaultPath != null).Select(row => row.VaultPath!).ToListAsync();

        return pbis.Concat(items).Order().ToList();
    }

    private sealed record BacklogMoveReportHolder(PowerLoom.Infrastructure.Backlog.Moving.Models.BacklogMoveReport Report);
}
