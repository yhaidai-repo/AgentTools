using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Pbis.Delete;
using PowerLoom.Features.Meetings.Import;
using PowerLoom.Features.Meetings.Models;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.UserNotes;
using PowerLoom.Features.Pbis.UserNotes.Models;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Infrastructure.Backlog.Models;
using PowerLoom.Infrastructure.Backlog.Moving;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Backlog;

// The last review round: a cleanup that must not trash a live child's notes, writers that must not create an unmounted backlog
// folder, the path budget in the move, longer parent loops, and the waits for the move at start.
[Collection(PowerLoomCollection.Name)]
public sealed class BacklogTreeFinalReviewTests(PowerLoomHost host)
{
    private const string LongSlug = "implement-the-patient-eligibility-verification-flow-for-the-payer-portal";

    [Fact]
    public async Task The_cleanup_leaves_a_closed_folder_that_still_holds_the_notes_of_a_child_re_parented_out_of_it_until_the_child_is_moved()
    {
        var seed = new BacklogSeed(host);
        var longAgo = DateTime.UtcNow.AddDays(-100);
        var q = seed.Other;
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var childNote = $"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md";
        var stale = $"pbi/PBI-{q}-q/pbi/PBI-{seed.Child}-child";

        db.WorkItems.AddRange(
            Closed(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), longAgo),
            seed.Pbi(q, "Q", $"pbi/PBI-{q}-q/PBI-{q}.md"),
            seed.Pbi(seed.Child, "Child", childNote, q));
        await db.SaveChangesAsync();
        db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.Pbi, EntityId = seed.Parent.ToString(), FromStatus = "done", ToStatus = "closed", At = longAgo, Actor = "test" });
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "parent");
        seed.Write($"pbi/PBI-{q}-q/PBI-{q}.md", "q");
        seed.Write(childNote, "# Child\n\n## Notes\n\nthe open child's own words\n");
        seed.Write($"{stale}/stale.md", "an older copy that blocks the child's move");

        await RenderAsync(seed.Child);

        var held = await CleanAsync(scope, seed);

        Assert.Empty(held.Actions);
        Assert.True(seed.Exists(childNote), "the child's note is still where its row says");
        Assert.Contains("the open child's own words", Encoding.UTF8.GetString(seed.Read(childNote)));

        Directory.Delete(Path.Combine(seed.Root, stale), recursive: true);
        await RenderAsync(seed.Child);

        var path = await db.WorkItems.AsNoTracking().Where(row => row.AdoId == seed.Child).Select(row => row.VaultPath).SingleAsync();
        var released = await CleanAsync(scope, seed);

        Assert.StartsWith($"pbi/PBI-{q}-q/", path);
        Assert.Contains("the open child's own words", Encoding.UTF8.GetString(seed.Read(path!)));
        Assert.Contains(released.Actions, action => action.Deleted && action.Target == seed.ParentFolder);
    }

    [Fact]
    public async Task Nothing_is_removed_trashed_or_written_while_the_backlog_is_not_mounted_and_no_writer_creates_its_folder()
    {
        var seed = new BacklogSeed(host);
        var longAgo = DateTime.UtcNow.AddDays(-100);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var files = scope.ServiceProvider.GetRequiredService<BacklogFiles>();

        db.WorkItems.AddRange(
            Closed(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), longAgo),
            seed.Pbi(seed.Other, "Gone", $"pbi/PBI-{seed.Other}-gone/PBI-{seed.Other}.md"));
        await db.SaveChangesAsync();
        db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.Pbi, EntityId = seed.Parent.ToString(), FromStatus = "done", ToStatus = "closed", At = longAgo, Actor = "test" });
        await db.SaveChangesAsync();
        Directory.Delete(seed.Root, recursive: true);
        await PbiDeletion.DeleteAsync(db, seed.Other, CancellationToken.None);

        await PbiDeletedHandler.Handle(new PbiDeleted(seed.Vault, seed.Other, $"pbi/PBI-{seed.Other}-gone/PBI-{seed.Other}.md"), files, scope.ServiceProvider.GetRequiredService<PbiNoteWriter>(), scope.ServiceProvider.GetRequiredService<BacklogRootCheck>(), db, NullLogger<PbiDeleted>.Instance, CancellationToken.None);
        await RenderAsync(seed.Parent);

        var cleaned = await CleanAsync(scope, seed);

        Assert.Empty(cleaned.Actions);
        Assert.Contains("not be mounted", cleaned.Note);
        Assert.False(Directory.Exists(seed.Root), "no handler, render or cleanup creates the folder of a backlog that is not there");

        await Assert.ThrowsAsync<BacklogNotMountedException>(() => files.WriteTextAsync(seed.Vault, "chats/pbi-1.md", "a chat note", CancellationToken.None));
        await Assert.ThrowsAsync<BacklogNotMountedException>(() => files.WriteOnceAsync(seed.Vault, "pbi/x/attachments/ATT-1-a.csv", [1, 2], CancellationToken.None));
        Assert.False(Directory.Exists(seed.Root));
    }

    [Fact]
    public async Task A_vault_with_no_notes_recorded_yet_may_create_its_backlog_folder_through_the_same_door()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var files = scope.ServiceProvider.GetRequiredService<BacklogFiles>();

        Directory.Delete(seed.Root, recursive: true);
        await files.WriteTextAsync(seed.Vault, "chats/pbi-1.md", "a chat note", CancellationToken.None);

        Assert.True(seed.Exists("chats/pbi-1.md"));
    }

    [Fact]
    public async Task The_delete_handler_waits_for_the_move_at_start()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var gate = new BacklogMoveGate();
        var root = new BacklogRootCheck(db, scope.ServiceProvider.GetRequiredService<BacklogFiles>(), gate);

        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "parent");

        var waiting = PbiDeletedHandler.Handle(new PbiDeleted(seed.Vault, seed.Parent, $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), scope.ServiceProvider.GetRequiredService<BacklogFiles>(), scope.ServiceProvider.GetRequiredService<PbiNoteWriter>(), root, db, NullLogger<PbiDeleted>.Instance, CancellationToken.None);

        await Task.Delay(100);

        Assert.False(waiting.IsCompleted);
        Assert.True(seed.Exists(seed.ParentFolder));

        gate.Open();
        await waiting;

        Assert.False(seed.Exists(seed.ParentFolder));
    }

    [Fact]
    public async Task A_task_upload_whose_name_does_not_fit_the_task_folder_is_moved_with_its_name_cut_and_a_second_run_plans_nothing()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var parentFolder = $"pbi/PBI-{seed.Parent}-{LongSlug[..56]}";
        var childFolder = $"pbi/PBI-{seed.Child}-{LongSlug[..56]}";
        var nested = $"{parentFolder}/pbi/PBI-{seed.Child}-{LongSlug[..24]}";
        var task = $"RT-{seed.Child}-001";
        var name = "Screenshot-of-the-eligibility-response-from-the-payer-portal-2026-11-12-final.png";

        db.WorkItems.AddRange(seed.Pbi(seed.Parent, "x", $"{parentFolder}/PBI-{seed.Parent}.md"), seed.Pbi(seed.Child, "x", $"{childFolder}/PBI-{seed.Child}.md", seed.Parent));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Child, ItemKinds.Research, $"{childFolder}/tasks/{task}.md"));

        var upload = seed.Upload(seed.Child, task, name);

        db.Attachments.Add(upload);
        await db.SaveChangesAsync();
        upload.VaultPath = $"{childFolder}/attachments/ATT-{upload.Id}-{name}";
        await db.SaveChangesAsync();
        seed.Write($"{parentFolder}/PBI-{seed.Parent}.md", "p");
        seed.Write($"{childFolder}/PBI-{seed.Child}.md", "c");
        seed.Write($"{childFolder}/tasks/{task}.md", "t");
        seed.Write(upload.VaultPath, "1,2");

        var mover = scope.ServiceProvider.GetRequiredService<BacklogTreeMover>();
        var first = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var second = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var stored = await db.Attachments.AsNoTracking().Where(row => row.Id == upload.Id).Select(row => row.VaultPath).SingleAsync();

        Assert.DoesNotContain(first.Skipped, skip => skip.Reason.Contains("longest path"));
        Assert.Equal(0, second.Moved);
        Assert.StartsWith($"{nested}/management/{task}/attachments/ATT-{upload.Id}-", stored);
        Assert.EndsWith(".png", stored);
        Assert.True(stored!.Length <= BacklogTree.PathMax, $"{stored.Length} characters");
        Assert.True(seed.Exists(stored));
    }

    [Fact]
    public async Task A_folder_is_not_moved_deeper_when_a_file_in_it_would_be_over_the_path_budget_there()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var (top, middle, leaf) = (seed.Parent, seed.Child, seed.Grandchild);
        var topFolder = $"pbi/PBI-{top}-{LongSlug[..40]}";
        var middleFolder = $"{topFolder}/pbi/PBI-{middle}-{LongSlug[..40]}";
        var leafFolder = $"pbi/PBI-{leaf}-{LongSlug[..40]}";
        var name = "Screenshot-of-the-eligibility-response-from-the-payer-portal-2026-11-12-final.png";

        db.WorkItems.AddRange(
            seed.Pbi(top, "x", $"{topFolder}/PBI-{top}.md"),
            seed.Pbi(middle, "x", $"{middleFolder}/PBI-{middle}.md", top),
            seed.Pbi(leaf, "x", $"{leafFolder}/PBI-{leaf}.md", middle));
        await db.SaveChangesAsync();

        var upload = seed.Upload(leaf, null, name);

        db.Attachments.Add(upload);
        await db.SaveChangesAsync();
        upload.VaultPath = $"{leafFolder}/attachments/ATT-{upload.Id}-{name}";
        await db.SaveChangesAsync();
        seed.Write($"{topFolder}/PBI-{top}.md", "t");
        seed.Write($"{middleFolder}/PBI-{middle}.md", "m");
        seed.Write($"{leafFolder}/PBI-{leaf}.md", "l");
        seed.Write(upload.VaultPath, "1,2");

        var report = await scope.ServiceProvider.GetRequiredService<BacklogTreeMover>().MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(0, report.Moved);
        Assert.Contains(report.Skipped, skip => skip.Path == leafFolder && skip.Reason.Contains("after the move"));
        Assert.True(seed.Exists(upload.VaultPath), "the work item stays, with its files, where they fit");
    }

    [Fact]
    public async Task Parents_that_loop_through_three_work_items_or_through_themselves_are_all_left_where_they_are_and_the_rest_still_moves()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var (a, b, c, d) = (seed.Parent, seed.Child, seed.Grandchild, seed.Other);
        var (e, f) = (seed.Other + 1000, seed.Other + 1001);

        db.WorkItems.AddRange(
            seed.Pbi(a, "A", $"pbi/PBI-{a}-a/PBI-{a}.md"),
            seed.Pbi(b, "B", $"pbi/PBI-{b}-b/PBI-{b}.md", a),
            seed.Pbi(c, "C", $"pbi/PBI-{c}-c/PBI-{c}.md", b),
            seed.Pbi(d, "D", $"pbi/PBI-{d}-d/PBI-{d}.md"),
            seed.Pbi(e, "E", $"pbi/PBI-{e}-e/PBI-{e}.md"),
            seed.Pbi(f, "F", $"pbi/PBI-{f}-f/PBI-{f}.md", e));
        await db.SaveChangesAsync();
        await db.WorkItems.Where(row => row.AdoId == a).ExecuteUpdateAsync(set => set.SetProperty(row => row.ParentId, c));
        await db.WorkItems.Where(row => row.AdoId == d).ExecuteUpdateAsync(set => set.SetProperty(row => row.ParentId, d));

        foreach (var (id, slug) in new[] { (a, "a"), (b, "b"), (c, "c"), (d, "d"), (e, "e"), (f, "f") })
            seed.Write($"pbi/PBI-{id}-{slug}/PBI-{id}.md", slug);

        var mover = scope.ServiceProvider.GetRequiredService<BacklogTreeMover>();
        var first = await mover.MoveAsync(seed.Vault, CancellationToken.None);
        var second = await mover.MoveAsync(seed.Vault, CancellationToken.None);

        Assert.Equal(4, first.Skipped.Count(skip => skip.Reason.Contains("loop of parents")));
        Assert.Equal(1, first.Moved);
        Assert.Equal(0, second.Moved);

        foreach (var (id, slug) in new[] { (a, "a"), (b, "b"), (c, "c"), (d, "d") })
            Assert.True(seed.Exists($"pbi/PBI-{id}-{slug}/PBI-{id}.md"), $"PBI-{id} stays");

        Assert.True(seed.Exists($"pbi/PBI-{e}-e/pbi/PBI-{f}-f/PBI-{f}.md"));
    }

    [Fact]
    public async Task A_render_keeps_the_stored_path_of_a_work_item_and_a_task_whose_files_are_not_on_disk_and_writes_there()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var childNote = $"pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md";
        var task = $"RT-{seed.Parent}-001";
        var taskNote = $"{seed.ParentFolder}/tasks/{task}.md";

        db.WorkItems.AddRange(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), seed.Pbi(seed.Child, "Child", childNote, seed.Parent));
        await db.SaveChangesAsync();
        db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, taskNote));
        await db.SaveChangesAsync();
        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "parent");

        await RenderAsync(seed.Child);
        await RenderAsync(seed.Parent);

        Assert.Equal(childNote, await db.WorkItems.AsNoTracking().Where(row => row.AdoId == seed.Child).Select(row => row.VaultPath).SingleAsync());
        Assert.Equal(taskNote, await db.LocalItems.AsNoTracking().Where(row => row.Id == task).Select(row => row.VaultPath).SingleAsync());
        Assert.True(seed.Exists(childNote) && seed.Exists(taskNote), "the render wrote at the stored paths");
        Assert.False(seed.Exists($"{seed.ParentFolder}/pbi") || seed.Exists($"{seed.ParentFolder}/management"), "nothing was written at the new places while the old files were missing");
    }

    [Fact]
    public async Task Saving_a_users_notes_says_the_backlog_may_not_be_mounted_when_its_folder_is_missing()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent", $"{seed.ParentFolder}/PBI-{seed.Parent}.md"));
        await db.SaveChangesAsync();
        Directory.Delete(seed.Root, recursive: true);

        var saved = await scope.ServiceProvider.GetRequiredService<UserNotesFile>().SaveAsync(seed.Parent, new SaveUserNotesRequest("mine", ""), CancellationToken.None);

        Assert.False(saved.Ok);
        Assert.Contains("may not be mounted", saved.Problem.Detail);
        Assert.False(Directory.Exists(seed.Root));
    }

    [Fact]
    public async Task A_meeting_is_not_imported_into_a_work_vault_whose_folder_is_missing_and_the_folder_is_not_created()
    {
        var vault = $"no-folder-{Guid.NewGuid():N}"[..20];
        using var scope = host.Host.Services.CreateScope();
        var files = scope.ServiceProvider.GetRequiredService<VaultFiles>();
        var meeting = new MeetingImport("audio-capture", "2026-11-12-0900", "Standup", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow, 60, null, null, "[00:00:01] Me: hi", 1, ["Me"]);

        var outcome = await scope.ServiceProvider.GetRequiredService<MeetingTaskCreation>().CreateAsync(vault, meeting, CancellationToken.None);

        Assert.Null(outcome.TaskId);
        Assert.Contains("may not be mounted", outcome.Message);
        Assert.False(files.FolderExists(vault));
        await Assert.ThrowsAsync<VaultNotMountedException>(() => files.WriteTextAsync(vault, "meetings/x.md", "t", CancellationToken.None));
        Assert.False(files.FolderExists(vault));
    }

    private async Task RenderAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PbiNotesRenderer>().RenderAsync(adoId, CancellationToken.None);
    }

    private static Task<CleanerResult> CleanAsync(IServiceScope scope, BacklogSeed seed)
    {
        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().OfType<ClosedPbiFoldersCleaner>().Single();

        return cleaner.CleanAsync(new CleanupContext(seed.Vault, new CleanupSettings { DryRun = false, ClosedPbiDays = 30 }, DateTimeOffset.UtcNow), CancellationToken.None);
    }

    private static WorkItem Closed(WorkItem row, DateTime at)
    {
        row.PipelineStatus = PipelineStatus.Closed;
        row.AdoChangedAt = at;

        return row;
    }
}
