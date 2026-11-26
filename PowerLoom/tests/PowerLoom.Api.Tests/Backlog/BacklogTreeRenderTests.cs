using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.Contracts;
using PowerLoom.Features.Cleanup;
using PowerLoom.Features.Cleanup.Cleaners;
using PowerLoom.Features.Cleanup.Models;
using PowerLoom.Features.Pbis.Delete;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Infrastructure.Backlog;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text;

namespace PowerLoom.Api.Tests.Backlog;

[Collection(PowerLoomCollection.Name)]
public sealed class BacklogTreeRenderTests(PowerLoomHost host)
{
    [Fact]
    public async Task A_child_is_filed_inside_its_parent_keeps_its_folder_when_renamed_and_moves_with_its_notes_when_re_parented()
    {
        var seed = new BacklogSeed(host);
        var (alpha, beta, gamma) = (seed.Parent, seed.Other, seed.Child);
        var task = $"RT-{gamma}-001";

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.AddRange(seed.Pbi(alpha, "Alpha"), seed.Pbi(beta, "Beta"), seed.Pbi(gamma, "Gamma", null, alpha));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item(task, gamma, ItemKinds.Research));
            await db.SaveChangesAsync();
        }

        foreach (var id in new[] { alpha, beta, gamma })
            await RenderAsync(id);

        var gammaNote = $"pbi/PBI-{alpha}-alpha/pbi/PBI-{gamma}-gamma/PBI-{gamma}.md";

        Assert.Equal(gammaNote, await PbiPathAsync(gamma));
        Assert.Equal($"pbi/PBI-{alpha}-alpha/pbi/PBI-{gamma}-gamma/management/{task}.md", await ItemPathAsync(task));
        Assert.True(seed.Exists(gammaNote));

        File.AppendAllText(Path.Combine(seed.Root, gammaNote), "\nthe user's own words\n");
        await UpdateAsync(db => db.WorkItems.Where(row => row.AdoId == alpha).ExecuteUpdateAsync(set => set.SetProperty(row => row.Title, "Alpha renamed")));
        await RenderAsync(alpha);

        Assert.Equal($"pbi/PBI-{alpha}-alpha/PBI-{alpha}.md", await PbiPathAsync(alpha));
        Assert.False(seed.Exists($"pbi/PBI-{alpha}-alpha-renamed"));

        await UpdateAsync(db => db.WorkItems.Where(row => row.AdoId == gamma).ExecuteUpdateAsync(set => set.SetProperty(row => row.ParentId, beta)));
        await RenderAsync(gamma);

        var moved = $"pbi/PBI-{beta}-beta/pbi/PBI-{gamma}-gamma";

        Assert.Equal($"{moved}/PBI-{gamma}.md", await PbiPathAsync(gamma));
        Assert.Equal($"{moved}/management/{task}.md", await ItemPathAsync(task));
        Assert.Contains("the user's own words", Encoding.UTF8.GetString(seed.Read($"{moved}/PBI-{gamma}.md")));
        Assert.False(seed.Exists($"pbi/PBI-{alpha}-alpha/pbi"));
    }

    [Fact]
    public async Task A_parent_without_a_note_gets_its_folder_when_its_first_child_needs_it_and_keeps_it()
    {
        var seed = new BacklogSeed(host);
        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.AddRange(seed.Pbi(seed.Parent, "First title"), seed.Pbi(seed.Child, "Child", null, seed.Parent));
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed.Child);
        await UpdateAsync(db => db.WorkItems.Where(row => row.AdoId == seed.Parent).ExecuteUpdateAsync(set => set.SetProperty(row => row.Title, "Another title")));
        await RenderAsync(seed.Parent);

        Assert.Equal($"pbi/PBI-{seed.Parent}-first-title/PBI-{seed.Parent}.md", await PbiPathAsync(seed.Parent));
        Assert.Equal($"pbi/PBI-{seed.Parent}-first-title/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", await PbiPathAsync(seed.Child));
        Assert.True(seed.Exists($"pbi/PBI-{seed.Parent}-first-title/PBI-{seed.Parent}.md"));
        Assert.True(seed.Exists($"pbi/PBI-{seed.Parent}-first-title/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md"));
    }

    [Fact]
    public async Task A_task_that_joins_a_flow_execution_moves_to_it_with_its_run_results()
    {
        var seed = new BacklogSeed(host);
        var task = $"RT-{seed.Parent}-001";
        long runId;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent"));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research));
            await db.SaveChangesAsync();
            runId = await seed.RunAsync(db, seed.Parent, task);
            db.RunResults.Add(seed.Result(seed.Parent, task, runId));
            await db.SaveChangesAsync();
            await seed.AddExecutionAsync(db);
        }

        await RenderAsync(seed.Parent);

        var management = $"{seed.ParentFolder}/management/{task}";

        Assert.True(seed.Exists($"{management}.md"));
        Assert.True(seed.Exists($"{management}/RUN-{runId}/result.md"));

        await UpdateAsync(db => db.LocalItems.Where(item => item.Id == task).ExecuteUpdateAsync(set => set.SetProperty(item => item.FlowExecutionId, seed.ExecutionId)));
        await RenderAsync(seed.Parent);

        var inFlow = $"{seed.ParentFolder}/flows/{seed.FlowId}/{seed.ExecutionId}/{task}";

        Assert.Equal($"{inFlow}.md", await ItemPathAsync(task));
        Assert.True(seed.Exists($"{inFlow}.md"));
        Assert.True(seed.Exists($"{inFlow}/RUN-{runId}/result.md"));
        Assert.False(seed.Exists($"{management}.md"));
        Assert.False(seed.Exists(management));
    }

    [Fact]
    public async Task A_task_of_a_deleted_execution_stays_with_the_flow_the_engine_recorded_on_it()
    {
        var seed = new BacklogSeed(host);
        var task = $"RT-{seed.Parent}-001";

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent"));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Research, null, """{"flowId":"FL-gone"}""", "FX-gone"));
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed.Parent);

        Assert.Equal($"{seed.ParentFolder}/flows/FL-gone/FX-gone/{task}.md", await ItemPathAsync(task));
    }

    [Fact]
    public async Task A_tasks_own_uploads_go_in_its_folder_and_a_work_items_in_its_attachments_folder()
    {
        var seed = new BacklogSeed(host);
        var task = $"RT-{seed.Parent}-001";
        Attachment forTask;
        Attachment forPbi;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent"));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Test));
            await db.SaveChangesAsync();
            forTask = seed.Upload(seed.Parent, task, "ids.csv");
            forPbi = seed.Upload(seed.Parent, null, "a b/spec?.pdf");
            db.Attachments.AddRange(forTask, forPbi);
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed.Parent);

        Assert.True(seed.Exists($"{seed.ParentFolder}/management/{task}/attachments/ATT-{forTask.Id}-ids.csv"));
        Assert.True(seed.Exists($"{seed.ParentFolder}/attachments/ATT-{forPbi.Id}-a-b-spec-.pdf"));
        Assert.Equal(Encoding.UTF8.GetBytes("1,2"), seed.Read($"{seed.ParentFolder}/management/{task}/attachments/ATT-{forTask.Id}-ids.csv"));
        Assert.Equal($"{seed.ParentFolder}/attachments/ATT-{forPbi.Id}-a-b-spec-.pdf", await StoredAttachmentPathAsync(forPbi.Id));
        Assert.Equal($"{seed.ParentFolder}/management/{task}/attachments/ATT-{forTask.Id}-ids.csv", await StoredAttachmentPathAsync(forTask.Id));
    }

    [Fact]
    public async Task A_task_without_a_pbi_has_its_note_runs_and_files_in_tasks()
    {
        var seed = new BacklogSeed(host);
        var task = $"WT-{seed.Parent}-001";
        var meeting = $"MT-{seed.Parent}-001";
        long runId;
        Attachment upload;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.LocalItems.AddRange(seed.Item(task, null, ItemKinds.Docs), seed.Item(meeting, null, ItemKinds.Meeting, "meetings/standup.md"));
            await db.SaveChangesAsync();
            runId = await seed.RunAsync(db, null, task);
            db.RunResults.Add(seed.Result(null, task, runId));
            upload = seed.Upload(null, task, "ids.csv");
            db.Attachments.Add(upload);
            await db.SaveChangesAsync();
        }

        await RenderTaskAsync(task);
        await RenderTaskAsync(meeting);

        Assert.Equal($"tasks/{task}.md", await ItemPathAsync(task));
        Assert.True(seed.Exists($"tasks/{task}.md"));
        Assert.True(seed.Exists($"tasks/{task}/RUN-{runId}/result.md"));
        Assert.True(seed.Exists($"tasks/{task}/attachments/ATT-{upload.Id}-ids.csv"));
        Assert.Equal("meetings/standup.md", await ItemPathAsync(meeting));
        Assert.False(seed.Exists("meetings"));

        await UpdateAsync(db => db.LocalItems.Where(item => item.Id == task).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Deleted)));
        await RenderTaskAsync(task);

        Assert.False(seed.Exists($"tasks/{task}.md"));
        Assert.True(seed.Exists($"tasks/{task}/RUN-{runId}/result.md"), "a deleted task's runs stay as its history");
    }

    [Fact]
    public async Task A_task_whose_row_is_deleted_during_the_render_leaves_no_note_and_fails_nothing()
    {
        var seed = new BacklogSeed(host);
        var task = $"WT-{seed.Parent}-001";
        var noteWasWritten = false;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.LocalItems.Add(seed.Item(task, null, ItemKinds.Docs));
            await db.SaveChangesAsync();
        }

        using var rendering = host.Host.Services.CreateScope();
        var renderingDb = rendering.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        // The renderer's first save comes right after it wrote the note.
        renderingDb.SavingChanges += (_, _) =>
        {
            noteWasWritten |= seed.Exists($"tasks/{task}.md");
            DeleteRow(task);
        };

        await rendering.ServiceProvider.GetRequiredService<TaskNotesRenderer>().RenderAsync(task, CancellationToken.None);
        await renderingDb.SaveChangesAsync();

        Assert.True(noteWasWritten);
        Assert.False(seed.Exists($"tasks/{task}.md"));
    }

    private void DeleteRow(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == itemId).ExecuteDelete();
    }

    [Fact]
    public async Task Deleting_a_work_item_removes_its_folder_with_the_child_items_nested_in_it()
    {
        var seed = new BacklogSeed(host);
        using var scope = await seed.OpenAsync();

        seed.Write($"{seed.ParentFolder}/PBI-{seed.Parent}.md", "parent");
        seed.Write($"{seed.ParentFolder}/pbi/PBI-{seed.Child}-child/PBI-{seed.Child}.md", "child");
        seed.Write($"{seed.ParentFolder}/management/RT-1/RUN-2/result.md", "result");
        seed.Write("pbi/PBI-1-other/PBI-1.md", "other");

        await PbiDeletedHandler.Handle(new PbiDeleted(seed.Vault, seed.Parent, $"{seed.ParentFolder}/PBI-{seed.Parent}.md"), scope.ServiceProvider.GetRequiredService<BacklogFiles>(), scope.ServiceProvider.GetRequiredService<PbiNoteWriter>(), scope.ServiceProvider.GetRequiredService<BacklogRootCheck>(), scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), NullLogger<PbiDeleted>.Instance, CancellationToken.None);

        Assert.False(seed.Exists(seed.ParentFolder));
        Assert.True(seed.Exists("pbi/PBI-1-other/PBI-1.md"));
    }

    [Fact]
    public async Task The_cleanup_trashes_a_closed_folder_with_its_closed_children_but_keeps_one_with_an_open_child_or_a_closed_child_of_an_open_parent()
    {
        var seed = new BacklogSeed(host);
        var longAgo = DateTime.UtcNow.AddDays(-100);
        var (closedWithClosed, closedChild, closedWithOpen, openChild, open, closedUnderOpen) = (seed.Parent, seed.Child, seed.Other, seed.Parent + 4, seed.Parent + 5, seed.Parent + 6);

        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var rows = new[]
        {
            Closed(seed.Pbi(closedWithClosed, "a", $"pbi/PBI-{closedWithClosed}-a/PBI-{closedWithClosed}.md"), longAgo),
            Closed(seed.Pbi(closedChild, "b", $"pbi/PBI-{closedWithClosed}-a/pbi/PBI-{closedChild}-b/PBI-{closedChild}.md", closedWithClosed), longAgo),
            Closed(seed.Pbi(closedWithOpen, "c", $"pbi/PBI-{closedWithOpen}-c/PBI-{closedWithOpen}.md"), longAgo),
            seed.Pbi(openChild, "d", $"pbi/PBI-{closedWithOpen}-c/pbi/PBI-{openChild}-d/PBI-{openChild}.md", closedWithOpen),
            seed.Pbi(open, "e", $"pbi/PBI-{open}-e/PBI-{open}.md"),
            Closed(seed.Pbi(closedUnderOpen, "f", $"pbi/PBI-{open}-e/pbi/PBI-{closedUnderOpen}-f/PBI-{closedUnderOpen}.md", open), longAgo),
        };

        db.WorkItems.AddRange(rows);
        await db.SaveChangesAsync();

        foreach (var row in rows.Where(row => row.PipelineStatus == PipelineStatus.Closed))
            db.StatusHistories.Add(new StatusHistory { EntityKind = EntityKind.Pbi, EntityId = row.AdoId.ToString(), FromStatus = "done", ToStatus = "closed", At = longAgo, Actor = "test" });

        await db.SaveChangesAsync();

        foreach (var row in rows)
            seed.Write(row.VaultPath!, "note");

        seed.Write(rows[1].VaultPath!, "# b\n\n## Notes\n\nthe child's own words\n");
        seed.Write($"chats/pbi-{closedChild}.md", "chat of the child");

        var cleaner = scope.ServiceProvider.GetServices<IArtefactCleaner>().OfType<ClosedPbiFoldersCleaner>().Single();
        var result = await cleaner.CleanAsync(new CleanupContext(seed.Vault, new CleanupSettings { DryRun = false, ClosedPbiDays = 30 }, DateTimeOffset.UtcNow), CancellationToken.None);

        Assert.False(seed.Exists($"pbi/PBI-{closedWithClosed}-a"));
        Assert.True(File.Exists(Path.Combine(seed.Root, ".trash", $"pbi/PBI-{closedWithClosed}-a/pbi/PBI-{closedChild}-b/PBI-{closedChild}.md")));
        Assert.True(seed.Exists($"pbi/PBI-{closedWithOpen}-c/pbi/PBI-{openChild}-d/PBI-{openChild}.md"), "a closed folder keeps its open child");
        Assert.True(seed.Exists($"pbi/PBI-{open}-e/pbi/PBI-{closedUnderOpen}-f/PBI-{closedUnderOpen}.md"), "a closed child waits in its open parent");
        Assert.Equal(2, result.Actions.Count(action => action.Deleted));
        Assert.Equal("the child's own words", await db.WorkItems.AsNoTracking().Where(row => row.AdoId == closedChild).Select(row => row.UserNotesMd).SingleAsync());
        Assert.False(seed.Exists($"chats/pbi-{closedChild}.md"), "the nested child's chat note goes to the trash with it");
        Assert.True(File.Exists(Path.Combine(seed.Root, ".trash", $"chats/pbi-{closedChild}.md")));
    }

    private static WorkItem Closed(WorkItem row, DateTime changedAt)
    {
        row.PipelineStatus = PipelineStatus.Closed;
        row.AdoChangedAt = changedAt;

        return row;
    }

    [Fact]
    public async Task A_file_that_is_not_a_readable_document_or_an_image_is_never_written_to_the_vault_and_its_note_says_where_to_download_it()
    {
        var seed = new BacklogSeed(host);
        var task = $"RT-{seed.Parent}-001";
        Attachment program;
        Attachment archive;
        Attachment shortcut;
        Attachment picture;

        using (var scope = await seed.OpenAsync())
        {
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            db.WorkItems.Add(seed.Pbi(seed.Parent, "Parent"));
            await db.SaveChangesAsync();
            db.LocalItems.Add(seed.Item(task, seed.Parent, ItemKinds.Test));
            await db.SaveChangesAsync();
            program = seed.Upload(seed.Parent, null, "invoice.exe");
            archive = seed.Upload(seed.Parent, task, "bundle.zip");
            shortcut = seed.Upload(seed.Parent, null, "report.pdf.lnk");
            picture = seed.Upload(seed.Parent, null, "shot.PNG");
            db.Attachments.AddRange(program, archive, shortcut, picture);
            await db.SaveChangesAsync();
        }

        await RenderAsync(seed.Parent);
        await RenderTaskAsync(task);

        var note = seed.ReadText($"{seed.ParentFolder}/PBI-{seed.Parent}.md");

        Assert.False(seed.Exists($"{seed.ParentFolder}/attachments/ATT-{program.Id}-invoice.exe"));
        Assert.False(seed.Exists($"{seed.ParentFolder}/attachments/ATT-{shortcut.Id}-report.pdf.lnk"));
        Assert.False(seed.Exists($"{seed.ParentFolder}/management/{task}/attachments/ATT-{archive.Id}-bundle.zip"));
        Assert.True(seed.Exists($"{seed.ParentFolder}/attachments/ATT-{picture.Id}-shot.PNG"));
        Assert.Equal([null, null, null], new[] { program.Id, archive.Id, shortcut.Id }.Select(id => StoredAttachmentPathAsync(id).Result));
        Assert.Contains($"ATT-{program.Id}-invoice.exe (3 bytes): not copied to the vault, download it in the web app: /pbis/{seed.Parent}/attachments/{program.Id}", note);
        Assert.DoesNotContain($"[[ATT-{program.Id}-invoice.exe]]", note);
        Assert.Contains($"[[ATT-{picture.Id}-shot.PNG]]", note);
    }

    private async Task RenderAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PbiNotesRenderer>().RenderAsync(adoId, CancellationToken.None);
    }

    private async Task RenderTaskAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<TaskNotesRenderer>().RenderAsync(itemId, CancellationToken.None);
    }

    private async Task UpdateAsync(Func<PowerLoomDbContext, Task> change)
    {
        using var scope = host.Host.Services.CreateScope();

        await change(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    private async Task<string?> PbiPathAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.VaultPath).SingleAsync();
    }

    private async Task<string?> ItemPathAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(row => row.Id == id).Select(row => row.VaultPath).SingleAsync();
    }

    private async Task<string?> StoredAttachmentPathAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Attachments.AsNoTracking().Where(row => row.Id == id).Select(row => row.VaultPath).SingleAsync();
    }
}
