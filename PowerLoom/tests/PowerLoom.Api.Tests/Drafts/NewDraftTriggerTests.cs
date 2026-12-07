using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.SyncTriggers;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Drafts;
using PowerLoom.Features.Drafts.Models;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.VaultCapture.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Drafts;

// `vault.newDraft` (plan AI): the draft scan raises one event per new draft; a flow with the trigger makes the docs task for it.
[Collection(PowerLoomCollection.Name)]
public sealed class NewDraftTriggerTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Writer = "draft-trigger-writer";
    private const string Prefix = "ndt-";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly List<string> _flows = [];

    public async Task InitializeAsync()
    {
        await SeedWriterAsync();
        await ForgetAsync();
    }

    public async Task DisposeAsync()
    {
        await ForgetAsync();
        await DeleteWriterAsync();
    }

    [Fact]
    public async Task The_first_scan_marks_the_drafts_already_there_as_seen_and_raises_nothing_for_them()
    {
        var flow = await SaveFlowAsync();

        SetDrafts(Draft("ndt-old-one"), Draft("ndt-old-two"));
        await ScanAsync();

        var events = await EventsAsync();

        Assert.Equal([KeyOf("ndt-old-one"), KeyOf("ndt-old-two")], events.Select(row => row.SubjectKey).Order());
        Assert.All(events, row => Assert.Equal(FlowTriggerOutcomes.Seeded, row.Outcome));
        Assert.Empty(await ExecutionsAsync(flow));
        Assert.Empty(await DraftTasksAsync());

        await ScanAsync();

        Assert.Equal(2, (await EventsAsync()).Count);
        Assert.Empty(await ExecutionsAsync(flow));
    }

    [Fact]
    public async Task A_new_draft_raises_one_event_and_the_flow_run_makes_a_docs_task_naming_it_and_a_later_scan_repeats_nothing()
    {
        var flow = await SaveFlowAsync();

        SetDrafts(Draft("ndt-old"));
        await ScanAsync();
        SetDrafts(Draft("ndt-old"), Draft("ndt-fresh", title: "Draft: Fresh topic (draft)"));
        await ScanAsync();
        await ScanAsync();

        var fresh = Assert.Single(await EventsAsync(), row => row.SubjectKey == KeyOf("ndt-fresh"));
        var execution = Assert.Single(await ExecutionsAsync(flow));
        var task = Assert.Single(await DraftTasksAsync());
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Equal((FlowTriggerOutcomes.Started, fresh.Id), (fresh.Outcome, execution.TriggerEventId));
        Assert.Equal(execution.ItemId, task.Id);
        Assert.Equal((ItemKinds.Docs, (int?)null, "Merge \"Fresh topic\"", "ndt-fresh"), (task.Kind, task.PbiId, task.Title, task.Body));
        Assert.Equal(("ndt-fresh", "draft/ndt-fresh.md", "pos", "[[pos-index]]", "session finding: powerloom", "2026-11-01"), (data.GetProperty("draft").GetString(), data.GetProperty("path").GetString(), data.GetProperty("project").GetString(), data.GetProperty("target").GetString(), data.GetProperty("source").GetString(), data.GetProperty("captured").GetString()));
        Assert.Equal("flow", data.GetProperty("createdBy").GetString());
        Assert.Equal("ndt-fresh", JsonDocument.Parse(fresh.Payload).RootElement.GetProperty("draft").GetProperty("name").GetString());
    }

    [Fact]
    public async Task Two_flows_on_one_draft_make_one_docs_task_and_the_second_flow_is_recorded_as_skipped_with_the_reason()
    {
        var first = await SaveFlowAsync();
        var second = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-two-flows"));
        await ScanAsync();

        var raised = Assert.Single(await EventsAsync(), row => row.SubjectKey == KeyOf("ndt-two-flows"));

        Assert.Single(await ExecutionsAsync(first));
        Assert.Empty(await ExecutionsAsync(second));
        Assert.Single(await DraftTasksAsync());
        Assert.Equal(FlowTriggerOutcomes.Started, raised.Outcome);
        Assert.Contains($"{second}: Skipped, draft ndt-two-flows already has an unfinished docs task.", raised.Detail);
    }

    [Fact]
    public async Task An_event_for_a_draft_that_got_its_docs_task_meanwhile_ends_skipped_and_starts_nothing()
    {
        var flow = await SaveFlowAsync();

        await SeedDocsTaskAsync("WT-ndt-9", "ndt-late", ItemStatus.InProgress);
        await HandleAsync(EventOf(Draft("ndt-late")));

        var raised = Assert.Single(await EventsAsync());

        Assert.Equal(FlowTriggerOutcomes.Skipped, raised.Outcome);
        Assert.Contains("already has an unfinished docs task", raised.Detail);
        Assert.Empty(await ExecutionsAsync(flow));
    }

    [Fact]
    public async Task A_draft_with_an_unfinished_docs_task_is_skipped_so_the_flow_and_the_hand_off_do_not_double_up()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        await SeedDocsTaskAsync("WT-ndt-1", "ndt-handed-off", ItemStatus.Open);
        await SeedDocsTaskAsync("WT-ndt-2", "ndt-blocked", ItemStatus.Blocked);
        await SeedDocsTaskAsync("WT-ndt-4", "ndt-running", ItemStatus.InProgress);
        await SeedDocsTaskAsync("WT-ndt-3", "ndt-finished", ItemStatus.Done);
        SetDrafts(Draft("ndt-handed-off"), Draft("ndt-blocked"), Draft("ndt-running"), Draft("ndt-finished"));
        await ScanAsync();

        var skipped = (await EventsAsync()).Where(row => row.Outcome == FlowTriggerOutcomes.Seeded).Select(row => row.SubjectKey).Order();
        var executions = await ExecutionsAsync(flow);

        Assert.Equal([KeyOf("ndt-blocked"), KeyOf("ndt-handed-off"), KeyOf("ndt-running")], skipped);
        Assert.Equal(["ndt-finished"], await StartedDraftsAsync(executions));
    }

    [Fact]
    public async Task With_no_flow_listening_the_event_is_only_recorded_and_the_scan_makes_no_task()
    {
        await SeedAsync();
        SetDrafts(Draft("ndt-nobody"));
        await ScanAsync();
        await ScanAsync();

        var recorded = Assert.Single(await EventsAsync());

        Assert.Equal((FlowTriggers.NewDraft, KeyOf("ndt-nobody"), FlowTriggerOutcomes.NoFlow), (recorded.Trigger, recorded.SubjectKey, recorded.Outcome));
        Assert.Empty(await DraftTasksAsync());
    }

    [Fact]
    public async Task A_draft_taken_by_the_flow_is_not_raised_again_after_its_task_ends_while_the_draft_stays()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-stays"));
        await ScanAsync();

        var task = Assert.Single(await DraftTasksAsync());

        await EndTaskAsync(task.Id);
        await ScanAsync();

        Assert.Single(await ExecutionsAsync(flow));
        Assert.Single(await EventsAsync());
    }

    // A draft merged and captured again under the same name has a new captured date, so it is a new draft.
    [Fact]
    public async Task A_draft_captured_again_under_the_same_name_raises_a_new_event_and_makes_a_new_task()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-again", captured: "2026-11-01"));
        await ScanAsync();
        await EndTaskAsync(Assert.Single(await DraftTasksAsync()).Id);
        SetDrafts();
        await ScanAsync();
        SetDrafts(Draft("ndt-again", captured: "2026-11-09"));
        await ScanAsync();

        Assert.Equal(["ndt-again:2026-11-01", "ndt-again:2026-11-09"], (await EventsAsync()).Select(row => row.SubjectKey));
        Assert.Equal(2, (await ExecutionsAsync(flow)).Count);
        Assert.Equal(["2026-11-01", "2026-11-09"], (await DraftTasksAsync()).Select(task => JsonDocument.Parse(task.Data!).RootElement.GetProperty("captured").GetString()).Order());
    }

    // The capture id is written when a draft is created and kept on append, so an append (which replaces the file) raises nothing.
    [Fact]
    public async Task An_append_keeps_the_capture_id_so_a_draft_that_is_appended_to_raises_no_new_event()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-grows", captureId: "ndt-11111111"));
        await ScanAsync();
        await EndTaskAsync(Assert.Single(await DraftTasksAsync()).Id);
        SetDrafts(Draft("ndt-grows", title: "Draft: grows, with a new fact", captureId: "ndt-11111111"));
        await ScanAsync();

        Assert.Equal(["draft:ndt-11111111"], (await EventsAsync()).Select(row => row.SubjectKey));
        Assert.Single(await ExecutionsAsync(flow));
    }

    // A date has no time: a draft merged and captured again on the same day has another capture id, so it is a new draft.
    [Fact]
    public async Task A_draft_deleted_and_captured_again_on_the_same_day_raises_a_new_event_by_its_new_capture_id()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-same-day", captureId: "ndt-11111111"));
        await ScanAsync();
        await EndTaskAsync(Assert.Single(await DraftTasksAsync()).Id);
        SetDrafts();
        await ScanAsync();
        SetDrafts(Draft("ndt-same-day", captureId: "ndt-22222222"));
        await ScanAsync();

        Assert.Equal(["draft:ndt-11111111", "draft:ndt-22222222"], (await EventsAsync()).Select(row => row.SubjectKey));
        Assert.Equal(2, (await ExecutionsAsync(flow)).Count);
    }

    [Fact]
    public async Task A_draft_without_a_capture_id_is_keyed_by_its_captured_date_and_one_with_an_id_by_the_id()
    {
        await SaveFlowAsync();
        await SeedAsync();
        SetDrafts(Draft("ndt-by-hand", captured: "2026-11-03"), Draft("ndt-with-id", captured: "", captureId: "ndt-33333333"));
        await ScanAsync();

        Assert.Equal(["draft:ndt-33333333", "ndt-by-hand:2026-11-03"], (await EventsAsync()).Select(row => row.SubjectKey));
    }

    // A vault that is not mounted is no vault with no drafts: its first scan fails, so no marker says the vault was seeded and the drafts
    // that are there once it is mounted are seeded, not fired.
    [Fact]
    public async Task A_scan_of_a_vault_whose_folder_is_missing_fails_and_seeds_nothing_so_the_old_drafts_are_seeded_once_it_is_there()
    {
        var flow = await SaveFlowAsync();
        var capture = host.Host.Services.GetRequiredService<FakeVaultCapture>();

        capture.Unmounted.Add(PowerLoomHost.Vault);

        try
        {
            await Assert.ThrowsAnyAsync<Exception>(ScanAsync);
        }
        finally
        {
            capture.Unmounted.Remove(PowerLoomHost.Vault);
        }

        Assert.False(await IsSeededAsync());
        Assert.Empty(await EventsAsync());

        SetDrafts(Draft("ndt-old-a"), Draft("ndt-old-b"));
        await ScanAsync();

        var events = await EventsAsync();

        Assert.Equal(2, events.Count);
        Assert.All(events, row => Assert.Equal(FlowTriggerOutcomes.Seeded, row.Outcome));
        Assert.Empty(await ExecutionsAsync(flow));
    }

    [Fact]
    public async Task At_most_twenty_drafts_are_raised_per_scan_and_the_rest_follow_on_the_next()
    {
        await SeedAsync();
        SetDrafts(Enumerable.Range(1, NewDraftTriggers.MaxPerRun + 5).Select(number => Draft($"ndt-many-{number:00}")).ToArray());
        await ScanAsync();

        Assert.Equal(NewDraftTriggers.MaxPerRun, (await EventsAsync()).Count);

        await ScanAsync();

        Assert.Equal(NewDraftTriggers.MaxPerRun + 5, (await EventsAsync()).Count);
    }

    [Fact]
    public async Task Starting_such_an_execution_over_makes_a_task_that_still_names_the_draft()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-over"));
        await ScanAsync();

        var execution = Assert.Single(await ExecutionsAsync(flow));
        var startedOver = await host.Host.PostJson(new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true), $"/api/flow-executions/{execution.Id}/start-over").Receive<FlowExecutionView>();
        var again = (await ExecutionsAsync(flow)).Single(candidate => candidate.Id == startedOver!.Id);
        var task = (await DraftTasksAsync()).Single(candidate => candidate.Id == again.ItemId);
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.NotEqual(execution.ItemId, task.Id);
        Assert.Equal(("ndt-over", "draft/ndt-over.md", "flow"), (data.GetProperty("draft").GetString(), data.GetProperty("path").GetString(), data.GetProperty("createdBy").GetString()));
        Assert.Equal((ItemKinds.Docs, "ndt-over"), (task.Kind, task.Body));
    }

    // Two scans of a vault that was never scanned seed it at the same time: neither fails on the marker or the events.
    [Fact]
    public async Task Two_first_scans_at_the_same_time_seed_the_drafts_once_and_neither_fails()
    {
        var drafts = new[] { Draft("ndt-race-one"), Draft("ndt-race-two") };

        await Task.WhenAll(SeedWithAsync(drafts), SeedWithAsync(drafts));

        var events = await EventsAsync();

        Assert.Equal(2, events.Count);
        Assert.All(events, row => Assert.Equal(FlowTriggerOutcomes.Seeded, row.Outcome));
    }

    [Fact]
    public async Task Renaming_a_draft_with_a_capture_id_makes_no_new_event_or_task_and_its_waiting_task_follows_it()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-before", captureId: "ndt-44444444"));
        await ScanAsync();
        SetDrafts(Draft("ndt-after", captureId: "ndt-44444444"));
        await ScanAsync();

        var task = Assert.Single(await DraftTasksAsync());

        Assert.Single(await EventsAsync());
        Assert.Single(await ExecutionsAsync(flow));
        Assert.Equal((ItemStatus.Open, "ndt-after", "ndt-after"), (task.Status, DraftTasks.DraftNameOf(task), task.Body));
        Assert.Equal("draft/ndt-after.md", JsonDocument.Parse(task.Data!).RootElement.GetProperty("path").GetString());
    }

    [Fact]
    public async Task A_draft_recorded_under_its_name_and_capture_id_is_not_raised_again()
    {
        await SaveFlowAsync();
        await SeedAsync();
        await RecordAsync("ndt-legacy:ndt-55555555");
        SetDrafts(Draft("ndt-legacy", captureId: "ndt-55555555"));
        await ScanAsync();

        Assert.Empty(await DraftTasksAsync());
    }

    [Fact]
    public async Task A_draft_left_two_days_after_its_task_ended_gets_one_retry_and_after_that_is_only_flagged()
    {
        var flow = await SaveFlowAsync();

        await StartedLongAgoAsync();
        await SeedAsync();
        SetDrafts(Draft("ndt-left", captureId: "ndt-66666666"));
        await ScanAsync();

        var first = Assert.Single(await DraftTasksAsync());

        await EndTaskAsync(first.Id);
        await AgeTaskAsync(first.Id);
        await ScanAsync();
        await ScanAsync();

        var tasks = await DraftTasksAsync();
        var retry = tasks.Single(task => task.Id != first.Id);

        Assert.Equal(2, tasks.Count);
        Assert.Equal(["draft:ndt-66666666", "draft:ndt-66666666:retry"], (await EventsAsync()).Select(row => row.SubjectKey));
        Assert.All(tasks, task => Assert.False(ItemData.Has(task.Data, DraftTasks.StuckKey)));

        await EndTaskAsync(retry.Id);
        await AgeTaskAsync(retry.Id);
        await ScanAsync();
        await ScanAsync();

        var flagged = (await DraftTasksAsync()).Single(task => task.Id == retry.Id);

        Assert.Equal(2, (await ExecutionsAsync(flow)).Count);
        Assert.Equal(tasks.Select(task => task.Id).Order(), ItemData.StringsOf(flagged.Data, DraftTasks.StuckKey).Order());
        Assert.False(ItemData.Has(flagged.Data, DraftTasks.NotRetriedKey));
    }

    [Fact]
    public async Task A_draft_whose_task_ended_before_retries_began_is_flagged_at_once_and_never_retried()
    {
        var flow = await SaveFlowAsync();

        await SeedAsync();
        SetDrafts(Draft("ndt-before-start"));
        await ScanAsync();

        var first = Assert.Single(await DraftTasksAsync());

        await EndTaskAsync(first.Id);
        await AgeTaskAsync(first.Id);
        await ScanAsync();
        await ScanAsync();

        var flagged = Assert.Single(await DraftTasksAsync());

        Assert.Single(await ExecutionsAsync(flow));
        Assert.Single(await EventsAsync());
        Assert.Equal([first.Id], ItemData.StringsOf(flagged.Data, DraftTasks.StuckKey));
        Assert.True(ItemData.BoolOf(flagged.Data, DraftTasks.NotRetriedKey));
    }

    [Fact]
    public async Task The_first_run_records_when_retries_began_and_later_runs_keep_it()
    {
        await ScanAsync();

        var first = await StartAsync();

        await ScanAsync();

        Assert.NotNull(first);
        Assert.Equal(first, await StartAsync());
    }

    [Fact]
    public async Task A_task_that_gave_up_is_cancelled_when_its_draft_is_retried()
    {
        var flow = await SaveFlowAsync();

        await StartedLongAgoAsync();
        await SeedAsync();
        SetDrafts(Draft("ndt-gave-up"));
        await ScanAsync();

        var first = Assert.Single(await DraftTasksAsync());

        await GiveUpAsync(first.Id);
        await AgeTaskAsync(first.Id);
        await ScanAsync();

        var tasks = await DraftTasksAsync();

        Assert.Equal(2, (await ExecutionsAsync(flow)).Count);
        Assert.Equal(ItemStatus.Cancelled, tasks.Single(task => task.Id == first.Id).Status);
    }

    [Fact]
    public async Task A_blocked_task_that_waits_for_a_person_is_not_retried()
    {
        var flow = await SaveFlowAsync();

        await StartedLongAgoAsync();
        await SeedAsync();
        SetDrafts(Draft("ndt-waits"));
        await ScanAsync();

        var first = Assert.Single(await DraftTasksAsync());

        await BlockTaskAsync(first.Id, attempts: 0, "Budget exceeded.");
        await AgeTaskAsync(first.Id);
        await ScanAsync();

        Assert.Single(await ExecutionsAsync(flow));
    }

    [Fact]
    public void The_draft_fields_of_a_task_travel_with_a_copy_of_it_and_a_task_without_a_draft_has_none()
    {
        var data = DraftTasks.DataOf("ndt-copy", "draft/ndt-copy.md", "pos", "[[pos-index]]", "chat", "2026-11-01");
        var carried = DraftTasks.DataCarriedOver(JsonSerializer.Serialize(data));

        Assert.Equal(data.OrderBy(pair => pair.Key), carried!.OrderBy(pair => pair.Key));
        Assert.Null(DraftTasks.DataCarriedOver("""{"createdBy":"flow"}"""));
        Assert.Null(DraftTasks.DataCarriedOver(null));
    }

    private static string KeyOf(string name, string captured = "2026-11-01") => $"{name}:{captured}";

    private static VaultDraft Draft(string name, string? title = null, string captured = "2026-11-01", string captureId = "")
    {
        return new VaultDraft(name, title ?? $"Draft: {name}", "pos", captured, "session finding: powerloom", "[[pos-index]]", $"draft/{name}.md", true, captureId);
    }

    private static SyncTriggerRaised EventOf(VaultDraft draft)
    {
        var named = new SyncTriggerDraft(draft.Name, draft.Title, draft.Project, draft.Captured, draft.Source, draft.Target, draft.Path);

        return new SyncTriggerRaised(PowerLoomHost.Vault, FlowTriggers.NewDraft, KeyOf(draft.Name, draft.Captured), new SyncTriggerPayload(draft.Title, "", Draft: named));
    }

    private void SetDrafts(params VaultDraft[] drafts)
    {
        host.Host.Services.GetRequiredService<FakeVaultCapture>().Drafts[PowerLoomHost.Vault] = [.. drafts];
    }

    // The scan seeds the first time it runs in a vault; a test that wants to see raised events has run it once on an empty folder.
    private async Task SeedAsync()
    {
        SetDrafts();
        await ScanAsync();
    }

    private async Task ScanAsync()
    {
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(context => context.PublishAsync(new ScanVaultDrafts(PowerLoomHost.Vault)));
    }

    private async Task<bool> IsSeededAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await VaultSettings.ReadRawAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, NewDraftTriggers.SeededSetting, CancellationToken.None) is not null;
    }

    private async Task HandleAsync(SyncTriggerRaised raised)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowTriggerRuns>().HandleAsync(raised, CancellationToken.None);
    }

    private async Task SeedWithAsync(VaultDraft[] drafts)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<NewDraftTriggers>().RunAsync(PowerLoomHost.Vault, drafts, CancellationToken.None);
    }

    private async Task<string> SaveFlowAsync()
    {
        var node = new FlowNodeInput("start", "agent", Writer, "docs", "{kind} for {flow}", 1, new FlowPosition(0, 0));
        var saved = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, $"Draft flow {_flows.Count + 1}", new FlowDefinitionInput([node], []), FlowTriggers.NewDraft), "/api/flows").Receive<SavedFlow>();

        _flows.Add(saved!.Id);

        return saved.Id;
    }

    private async Task<List<FlowTriggerEvent>> EventsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.AsNoTracking()
            .Where(row => row.Vault == PowerLoomHost.Vault && row.Trigger == FlowTriggers.NewDraft && (row.SubjectKey.StartsWith(Prefix) || row.SubjectKey.StartsWith("draft:" + Prefix))).OrderBy(row => row.SubjectKey).ToListAsync();
    }

    private async Task<List<FlowExecution>> ExecutionsAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(execution => execution.FlowId == flowId).OrderBy(execution => execution.Id).ToListAsync();
    }

    private async Task<List<string>> StartedDraftsAsync(List<FlowExecution> executions)
    {
        var ids = executions.Select(execution => execution.ItemId).ToList();
        var tasks = await DraftTasksAsync();

        return tasks.Where(task => ids.Contains(task.Id)).Select(DraftTasks.DraftNameOf).Order().ToList();
    }

    // The docs tasks of the test's drafts that a flow run made (the ones a test seeds by hand have WT-ndt ids).
    private async Task<List<LocalItem>> DraftTasksAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.FromSql($"select * from local_item where kind = 'docs' and vault = {PowerLoomHost.Vault} and data->>'draft' like {Prefix + "%"} and id not like 'WT-ndt-%'")
            .AsNoTracking().OrderBy(item => item.Id).ToListAsync();
    }

    private async Task SeedDocsTaskAsync(string id, string draft, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Docs, Vault = PowerLoomHost.Vault, Title = $"Merge draft: {draft}", Status = status, Assignee = AgentStages.AnyAgent, Body = draft, Data = JsonSerializer.Serialize(new { draft }), HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    private async Task EndTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == id).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Done));
    }

    // As if the vault's first run was long ago, so a task aged past the retry delay still ended after it.
    private async Task StartedLongAgoAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await VaultSettings.SaveAsync(db, PowerLoomHost.Vault, LeftoverDrafts.StartSetting, new LeftoverDraftsStart(DateTime.UtcNow.AddDays(-30)), CancellationToken.None);
    }

    private async Task<string?> StartAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await VaultSettings.ReadRawAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, LeftoverDrafts.StartSetting, CancellationToken.None);
    }

    private Task GiveUpAsync(string id) => BlockTaskAsync(id, attempts: 3, "Failed 3 times; the last error: boom");

    private async Task BlockTaskAsync(string id, int attempts, string reason)
    {
        using var scope = host.Host.Services.CreateScope();
        var held = JsonSerializer.Serialize(new[] { reason });

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Blocked).SetProperty(item => item.Attempts, attempts).SetProperty(item => item.HeldBy, held));
    }

    private async Task AgeTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        DateTime? longAgo = DateTime.UtcNow - LeftoverDrafts.RetryAfter - TimeSpan.FromHours(1);

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.ClosedAt, longAgo).SetProperty(item => item.UpdatedAt, longAgo.Value));
    }

    private async Task RecordAsync(string subjectKey)
    {
        using var scope = host.Host.Services.CreateScope();
        var raised = new SyncTriggerRaised(PowerLoomHost.Vault, FlowTriggers.NewDraft, subjectKey, new SyncTriggerPayload("", ""));

        await FlowTriggerEvents.RecordAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), raised, FlowTriggerOutcomes.Started, CancellationToken.None);
    }

    private async Task SeedWriterAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Writer, label = Writer, enabled = false, handles = new[] { "docs" } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Writer}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    private async Task DeleteWriterAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Writer}");
    }

    // The flows, executions, events, tasks and the seeded flag of this class, so the next test meets a vault whose drafts were never scanned.
    // The system flow's marker is set: the scan must not add its own New draft flow to these tests.
    private async Task ForgetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var flows = await db.Flows.Where(flow => flow.Vault == PowerLoomHost.Vault && flow.Trigger == FlowTriggers.NewDraft).Select(flow => flow.Id).ToListAsync();

        await db.FlowExecutions.Where(execution => flows.Contains(execution.FlowId)).ExecuteDeleteAsync();
        await db.Flows.Where(flow => flows.Contains(flow.Id)).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Trigger == FlowTriggers.NewDraft && (row.SubjectKey.StartsWith(Prefix) || row.SubjectKey.StartsWith("draft:" + Prefix))).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"delete from local_item where vault = {PowerLoomHost.Vault} and kind = 'docs' and data->>'draft' like {Prefix + "%"}");
        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, NewDraftTriggers.SeededSetting, CancellationToken.None);
        await VaultSettings.DeleteAsync(db, PowerLoomHost.Vault, LeftoverDrafts.StartSetting, CancellationToken.None);
        await VaultSettings.SaveIfAbsentAsync(db, PowerLoomHost.Vault, DocsFromDraftsFlow.SeededSetting, true, CancellationToken.None);
        host.Host.Services.GetRequiredService<FakeVaultCapture>().Drafts.Remove(PowerLoomHost.Vault);
        host.Host.Services.GetRequiredService<FakeVaultCapture>().Unmounted.Remove(PowerLoomHost.Vault);
        _flows.Clear();
    }
}
