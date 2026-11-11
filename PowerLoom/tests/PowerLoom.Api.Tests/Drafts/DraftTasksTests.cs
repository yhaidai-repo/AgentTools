using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Drafts;
using PowerLoom.Infrastructure.Scheduling;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Drafts;

[Collection(PowerLoomCollection.Name)]
public sealed class DraftTasksTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    // The scan makes no agent task (user decision 2026-11-11); tasks that exist for a draft end when the draft is gone.
    [Fact]
    public async Task The_scan_creates_no_tech_writer_task_and_a_gone_draft_ends_its_task_and_marks_the_capture_merged()
    {
        const int adoId = 67001;
        var capture = host.Host.Services.GetRequiredService<FakeVaultCapture>();
        var captureId = await SeedAsync(adoId, "pos-topic");

        capture.Drafts[PowerLoomHost.Vault] =
        [
            new VaultDraft("chat-note", "Draft: Chat note", "pos", "2026-10-11", "chat", "[[pos-index]]", "draft/chat-note.md", false),
            new VaultDraft("pos-topic", "Topic (draft)", "pos", "2026-10-10", "session finding: powerloom", "[[pos-index]]", "draft/pos-topic.md", true),
        ];

        await ScanAsync();
        await ScanAsync();

        Assert.Empty(await DraftTasksAsync());

        var topic = await SeedTaskAsync("WT-67001-1", "pos-topic", adoId);
        var chat = await SeedTaskAsync("WT-67001-2", "chat-note", null);

        capture.Drafts[PowerLoomHost.Vault].RemoveAll(draft => draft.Name == "pos-topic");
        await ScanAsync();

        var ended = await LoadTaskAsync(topic);

        Assert.Equal(2, (await DraftTasksAsync()).Count);
        Assert.Equal(ItemStatus.Done, ended.Status);
        Assert.StartsWith("The draft is no longer in draft/", ended.Resolution);
        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync(chat)).Status);
        Assert.Equal("merged", await CaptureStatusAsync(captureId));
        Assert.Contains(await CronEntriesAsync(), entry => entry.Key == $"drafts:{PowerLoomHost.Vault}" && entry.Message is ScanVaultDrafts scan && scan.Vault == PowerLoomHost.Vault);
    }

    private async Task<string> SeedTaskAsync(string id, string draft, int? pbiId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Docs, PbiId = pbiId, Vault = PowerLoomHost.Vault, Title = $"Merge draft: {draft}", Status = ItemStatus.Open, Assignee = AgentStages.AnyAgent, Body = draft, Data = $$"""{"draft":"{{draft}}"}""", HeldBy = "[]" });
        await db.SaveChangesAsync();

        return id;
    }

    private async Task ScanAsync()
    {
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(context => context.PublishAsync(new ScanVaultDrafts(PowerLoomHost.Vault)));
    }

    private async Task<int> SeedAsync(int adoId, string captureName)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = adoId, Stage = "research", Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow };
        var capture = new VaultCapture { Run = run, PbiId = adoId, Title = "Topic", Project = "pos", Target = "[[pos-index]]", Captured = "[]", ToFill = "[]", Name = captureName, Assumptions = "[]", Status = "created", Errors = "[]" };

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"PBI {adoId}", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        db.VaultCaptures.Add(capture);
        await db.SaveChangesAsync();

        return capture.Id;
    }

    private async Task<List<LocalItem>> DraftTasksAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking()
            .Where(item => item.Kind == ItemKinds.Docs && item.Vault == PowerLoomHost.Vault && (item.Body == "pos-topic" || item.Body == "chat-note")).OrderBy(item => item.Id).ToListAsync();
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<string> CaptureStatusAsync(int id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().VaultCaptures.AsNoTracking().Where(capture => capture.Id == id).Select(capture => capture.Status).SingleAsync();
    }

    private async Task<List<CronEntry>> CronEntriesAsync()
    {
        var entries = new List<CronEntry>();

        foreach (var source in host.Host.Services.GetServices<ICronSource>())
            entries.AddRange(await source.EntriesAsync(CancellationToken.None));

        return entries;
    }
}
