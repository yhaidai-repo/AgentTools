using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Features.Tasks.RerunTasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// User decision 2026-11-26: in an Auto orchestrated execution the Coordinator (the entry's run) answers, dismisses and re-runs what would
// wait for a person, only in its own execution, within caps; it is woken through the dispatcher when something new waits; and the
// execution finishes with follow-ups for a person still open. The agents are disabled, so nothing claims their tasks unasked.
[Collection(PowerLoomCollection.Name)]
public sealed class CoordinatorAutoTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Lead = "coordinator-auto-lead";
    private const string Worker = "coordinator-auto-worker";
    private const string Why = "The PBI asks for a month; nothing says otherwise.";
    private const string IdMark = "-CA-";
    private const string FirstAnswer = "14 days";
    private const int ItemRuns = CoordinatorCaps.MaxWakesPerItem;
    private const int ExecutionWakes = CoordinatorCaps.MaxWakesPerExecution;
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public Task InitializeAsync() => SeedAgentsAsync(leadEnabled: false);

    public async Task DisposeAsync()
    {
        await using var scope = await ScopeAsync();

        await FlowTestExecutions.CancelActiveAsync(scope.Db);
        await scope.Db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({Lead}, {Worker})");

        // An open access request would show in the vault's system status for the other tests.
        await scope.Db.LocalItems.Where(item => item.Id.Contains(IdMark) && item.Status == ItemStatus.Open).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Cancelled));
    }

    [Fact]
    public async Task The_Coordinator_answers_a_workers_question_of_its_own_execution_and_the_answer_is_its_assumption()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var question = await SeedQuestionAsync(started, worker);

        await WaitForAsync(worker, question);

        var (status, _) = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days"));
        var answered = await LoadAsync(question);
        var data = JsonDocument.Parse(answered.Data!).RootElement;
        var decision = Assert.Single(CoordinationData.Of((await LoadAsync(started.EntryId)).Data).Decisions);

        Assert.Equal(200, status);
        Assert.Equal((ItemStatus.Answered, "30 days"), (answered.Status, answered.Resolution));
        Assert.Equal(("coordinator", "30 days"), (data.GetProperty("answer").GetProperty("by").GetString(), data.GetProperty("answer").GetProperty("comment").GetString()));
        Assert.Equal(("coordinator", started.RunId), (data.GetProperty("assumption").GetProperty("by").GetString(), data.GetProperty("assumption").GetProperty("runId").GetInt64()));
        Assert.Equal($"coordinator:{started.ExecutionId}", await LastActorAsync(question));
        Assert.Equal((true, Why, started.RunId), (decision.Assumption, decision.Why, decision.RunId));
        Assert.Equal(new CoordinatorAction(question, CoordinatorActions.Answer, worker), decision.Resolved);
        Assert.Empty(await OpenDependenciesAsync(worker));
    }

    [Fact]
    public async Task A_person_task_is_finished_through_its_form_and_a_question_or_worker_task_is_dismissed()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var spare = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var human = await SeedItemAsync(started, worker, ItemKinds.Human, """{"form":{"fields":[{"id":"done","label":"What did you do?","kind":"select","options":["Re-ran the task","Created the task myself"],"required":true,"default":null}]}}""");
        var question = await SeedQuestionAsync(started, worker);
        var answers = new Dictionary<string, JsonElement> { ["done"] = JsonSerializer.SerializeToElement("Re-ran the task") };

        var finished = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(human, CoordinatorActions.Answer, Why, Answers: answers));
        var dismissed = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Dismiss, "Asked twice; the earlier answer stands."));
        var cancelled = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(spare, CoordinatorActions.Dismiss, "Its piece is done by another worker."));
        var form = JsonDocument.Parse((await LoadAsync(human)).Data!).RootElement.GetProperty("answer");

        Assert.Equal([200, 200, 200], new[] { finished.Status, dismissed.Status, cancelled.Status });
        Assert.Equal((ItemStatus.Done, "Re-ran the task", "coordinator"), ((await LoadAsync(human)).Status, form.GetProperty("values").GetProperty("done").GetString(), form.GetProperty("by").GetString()));
        Assert.Equal(ItemStatus.Dismissed, (await LoadAsync(question)).Status);
        Assert.Equal(ItemStatus.Cancelled, (await LoadAsync(spare)).Status);
        Assert.Equal(3, CoordinationData.Of((await LoadAsync(started.EntryId)).Data).Decisions.Count(decision => decision.Resolved is not null));
    }

    [Fact]
    public async Task A_blocked_worker_task_is_re_run_new_to_the_Coordinator_and_at_most_three_times()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Blocked);
        var statuses = new List<int>();

        for (var rerun = 0; rerun < CoordinatorCaps.MaxRerunsPerTask; rerun++)
        {
            await MarkBlockedAndSeenAsync(worker, started.RunId);
            statuses.Add((await ResolveAsync(started.RunId, new CoordinatorResolveRequest(worker, CoordinatorActions.Rerun, "The outage it hit is over."))).Status);
        }

        var reopened = await LoadAsync(worker);

        await MarkBlockedAndSeenAsync(worker, started.RunId);

        var (fourth, detail) = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(worker, CoordinatorActions.Rerun, "Once more."));

        Assert.Equal([200, 200, 200], statuses);
        Assert.Equal(ItemStatus.Open, reopened.Status);
        Assert.False(ItemData.Has(reopened.Data, ItemData.CoordinatorSeenKey));
        Assert.Equal((409, ItemStatus.Blocked), (fourth, (await LoadAsync(worker)).Status));
        Assert.Contains("continue", detail);
    }

    // The per-task model is no marker of an execution or of the Coordinator: the claim of the target and a re-run both keep it.
    [Fact]
    public async Task The_claimed_entry_and_a_worker_task_the_Coordinator_re_runs_keep_their_chosen_model()
    {
        var started = await StartAsync(targetData: """{"createdBy":"user","runModel":{"model":"gpt-6.1-sol","effort":"low"}}""");
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Blocked, """{"flowNodeId":"work","runModel":{"model":"claude-haiku-5-5"}}""");

        await MarkBlockedAndSeenAsync(worker, started.RunId);

        var (status, _) = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(worker, CoordinatorActions.Rerun, "The outage it hit is over."));
        var reopened = await LoadAsync(worker);

        Assert.Equal((200, ItemStatus.Open), (status, reopened.Status));
        Assert.Equal("claude-haiku-5-5", RunModels.StoredIn(reopened.Data)?.GetProperty("model").GetString());
        Assert.Equal("gpt-6.1-sol", RunModels.StoredIn((await LoadAsync(started.EntryId)).Data)?.GetProperty("model").GetString());
    }

    [Fact]
    public async Task A_worker_that_keeps_asking_is_blocked_after_five_answers_and_its_next_question_wakes_nobody()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var questions = new List<string>();

        for (var number = 0; number <= CoordinatorCaps.MaxAnswersPerRaisingTask; number++)
            questions.Add(await SeedQuestionAsync(started, worker));

        var statuses = new List<int>();

        foreach (var question in questions)
            statuses.Add((await ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days"))).Status);

        var blocked = await LoadAsync(worker);

        Assert.Equal([200, 200, 200, 200, 200, 409], statuses);
        Assert.Equal(ItemStatus.Blocked, blocked.Status);
        Assert.Contains("still asks", blocked.HeldBy);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(questions[^1])).Status);
        Assert.True(ItemData.Has((await LoadAsync(questions[^1])).Data, ItemData.CoordinatorSeenKey));
    }

    // The wake-up: the entry waits for its worker's task, which waits for a question. The entry may start (the execution's items hold it
    // no more) while the question is new to the Coordinator, and the dispatcher claims it; once a run is shown the question, it doesn't.
    [Fact]
    public async Task A_new_question_in_the_execution_wakes_the_entry_through_the_dispatcher_once()
    {
        var started = await StartAsync(beginRun: false);
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var question = await SeedQuestionAsync(started, worker);

        await WaitForAsync(worker, question);
        await WaitForAsync(started.EntryId, worker);

        var waived = await WaivedAsync(started.EntryId);
        var held = await ReasonsAsync(started.EntryId, null);
        var released = await ReasonsAsync(started.EntryId, waived);

        Assert.Equal(started.ExecutionId, waived);
        Assert.Contains(held, reason => reason.Contains(worker));
        Assert.Empty(released);

        await SeedAgentsAsync(leadEnabled: true);
        await host.Host.Services.TrackActivity().Timeout(Timeout).DoNotAssertOnExceptionsDetected().ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async context => await context.InvokeAsync(new DispatchAgent(Lead, Explicit: true, TaskId: started.EntryId))));
        await SeedAgentsAsync(leadEnabled: false);

        Assert.Equal(ItemStatus.InProgress, (await LoadAsync(started.EntryId)).Status);

        var runId = await BeginRunAsync(started.EntryId);
        var claimed = await host.Host.PostJson(new { }, $"/api/runs/{runId}/coordinator/open-items").Receive<CoordinatorOpenItems>();

        Assert.Equal([(question, worker, (string?)null)], claimed!.Items.Select(item => (item.Id, item.RaisedBy, item.PersonOnly)));
        Assert.Null(await WaivedAsync(started.EntryId));
    }

    [Fact]
    public async Task An_Ask_execution_neither_wakes_its_entry_nor_lets_it_resolve_anything()
    {
        var started = await StartAsync(approval: RunConfigs.Ask);
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var question = await SeedQuestionAsync(started, worker);

        var (status, detail) = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days"));

        Assert.Null(await WaivedAsync(started.EntryId));
        Assert.Equal(403, status);
        Assert.Contains("no running Coordinator of an Auto orchestrated flow execution", detail);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    // The scope is read before the entry task's row is locked; whatever ended the execution while the call waited for the lock decides.
    [Fact]
    public async Task An_execution_cancelled_while_the_Coordinator_waits_for_the_entry_lock_resolves_nothing()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var question = await SeedQuestionAsync(started, worker);

        using var holderScope = host.Host.Services.CreateScope();
        var holder = holderScope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await using var transaction = await holder.Database.BeginTransactionAsync();

        await holder.Database.ExecuteSqlAsync($"select 1 from local_item where id = {started.EntryId} for update");

        var resolving = ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days"));

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(resolving));

        await holder.Database.ExecuteSqlAsync($"update flow_execution set status = 'cancelled', finished_at = now() where id = {started.ExecutionId}");
        await transaction.CommitAsync();

        var (status, detail) = await resolving;

        Assert.Equal(403, status);
        Assert.Contains("no running Coordinator of an Auto orchestrated flow execution", detail);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    // Scoped from stored data alone: another execution's item, a worker's run, an ended or an earlier run of the entry get nothing.
    [Fact]
    public async Task Only_the_latest_running_run_of_the_entry_resolves_and_only_what_waits_in_its_own_execution()
    {
        var own = await StartAsync();
        var other = await StartAsync();
        var worker = await SeedWorkerTaskAsync(own, ItemStatus.Open);
        var question = await SeedQuestionAsync(own, worker);
        var workerRun = await BeginRunAsync(worker);
        var answer = new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days");

        var fromOtherExecution = await ResolveAsync(other.RunId, answer);
        var fromWorker = await ResolveAsync(workerRun, answer);
        var laterRun = await AddRunAsync(own.EntryId);
        var fromEarlierRun = await ResolveAsync(own.RunId, answer);

        await EndRunAsync(laterRun);

        var fromEndedRun = await ResolveAsync(laterRun, answer);

        Assert.Equal((403, true), (fromOtherExecution.Status, fromOtherExecution.Body.Contains($"no item of your flow execution {other.ExecutionId}")));
        Assert.Equal([403, 403, 403], new[] { fromWorker.Status, fromEarlierRun.Status, fromEndedRun.Status });
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    // The guards a person's items keep: a fact proposal and a credential stay for a person; the approval of an unpushed build of its own
    // execution is the Coordinator's to give, and its close names the execution for isBuildApproved.
    [Fact]
    public async Task Facts_and_credentials_stay_for_a_person_and_the_approval_of_an_unpushed_build_is_given_for_the_execution()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var fact = await SeedItemAsync(started, worker, ItemKinds.Question, """{"fact":{"kind":"fact","text":"Orders archive after 30 days"}}""");
        var credential = await SeedItemAsync(started, worker, ItemKinds.Human, """{"accessRequest":{"kind":"sql","resource":"Orders DB"}}""", inExecution: false);
        var build = await SeedItemAsync(started, worker, ItemKinds.Human, """{"accessRequest":{"kind":"localStack","resource":"build of unpushed api@aaaaaaaaaaaa","target":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}}""", inExecution: false);
        var claimed = await host.Host.PostJson(new { }, $"/api/runs/{started.RunId}/coordinator/open-items").Receive<CoordinatorOpenItems>();

        var onFact = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(fact, CoordinatorActions.Answer, Why, "Accept"));
        var onCredential = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(credential, CoordinatorActions.Answer, Why, "Done"));
        var onBuild = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(build, CoordinatorActions.Answer, "The branch only changes the export.", "Approve"));

        Assert.Equal([(credential, false), (build, true)], claimed!.Items.Select(item => (item.Id, item.PersonOnly is null)));
        Assert.Equal((409, 409, 200), (onFact.Status, onCredential.Status, onBuild.Status));
        Assert.Equal((ItemStatus.Open, ItemStatus.Open, ItemStatus.Done), ((await LoadAsync(fact)).Status, (await LoadAsync(credential)).Status, (await LoadAsync(build)).Status));
        Assert.Equal($"coordinator:{started.ExecutionId}", await LastActorAsync(build));
    }

    // A step that changes PowerLoom is made by a person in the task (the control saves it): the Coordinator may not report it done, only cancel it.
    [Fact]
    public async Task A_person_task_with_a_PowerLoom_step_is_not_done_in_a_persons_place_but_may_be_cancelled()
    {
        const string steps = """{"steps":[{"action":"Add the repo","source":"powerloom","resource":"PBI repos","target":{"setting":"pbi.repos","adoId":1,"add":["MobileApi"],"remove":[]}}]}""";
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var kept = await SeedItemAsync(started, worker, ItemKinds.Human, steps);
        var dropped = await SeedItemAsync(started, worker, ItemKinds.Human, steps);

        var done = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(kept, CoordinatorActions.Answer, Why, "Done"));
        var cancelled = await ResolveAsync(started.RunId, new CoordinatorResolveRequest(dropped, CoordinatorActions.Dismiss, "The PBI no longer needs the repo."));

        Assert.Equal((409, 200), (done.Status, cancelled.Status));
        Assert.Contains("changes PowerLoom settings: only a person can do it in the task", done.Body);
        Assert.Equal((ItemStatus.Open, ItemStatus.Cancelled), ((await LoadAsync(kept)).Status, (await LoadAsync(dropped)).Status));
    }

    // Completion on Auto: the entry Done and no agent task open finish the execution, a follow-up for a person stays open. On Ask it holds.
    [Fact]
    public async Task An_Auto_execution_finishes_with_a_follow_up_for_a_person_still_open_and_an_Ask_one_does_not()
    {
        var auto = await StartAsync();
        var ask = await StartAsync(approval: RunConfigs.Ask);
        var autoFollowUp = await SeedItemAsync(auto, auto.EntryId, ItemKinds.Human, """{"why":"Review the branch and push it"}""");
        var askFollowUp = await SeedItemAsync(ask, ask.EntryId, ItemKinds.Human, """{"why":"Review the branch and push it"}""");

        await SeedWorkerTaskAsync(auto, ItemStatus.Done);
        await SetStatusAsync(auto.EntryId, ItemStatus.Done);
        await SetStatusAsync(ask.EntryId, ItemStatus.Done);

        Assert.Equal(FlowStatuses.Done, (await AdvanceAsync(auto.ExecutionId)).Status);
        Assert.Equal(FlowStatuses.Running, (await AdvanceAsync(ask.ExecutionId)).Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(autoFollowUp)).Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(askFollowUp)).Status);
    }


    [Fact]
    public async Task An_open_follow_up_delays_the_PBIs_done_and_the_time_question_until_it_is_closed()
    {
        const int adoId = 70621;
        var started = await StartAsync();
        var followUp = await SeedItemAsync(started, started.EntryId, ItemKinds.Human, """{"why":"Review the branch and push it"}""");

        await SetTargetPbiAsync(started.EntryId, adoId);
        await SeedWorkerTaskAsync(started, ItemStatus.Done);
        await SetStatusAsync(started.EntryId, ItemStatus.Done);

        Assert.Equal(FlowStatuses.Done, (await AdvanceAsync(started.ExecutionId)).Status);

        var whileOpen = (await PbiStatusAsync(adoId), (await TimeQuestionsAsync(started.ExecutionId)).Count);

        await host.Host.PostJson(new CloseRequest(null, CloseDecision.Done, "Pushed", false), $"/api/items/{followUp}/close").Receive<ClosedItem>();
        await AdvanceAsync(started.ExecutionId);

        Assert.Equal((PipelineStatus.New, 0), whileOpen);
        Assert.Equal(PipelineStatus.Done, await PbiStatusAsync(adoId));
        Assert.Equal(adoId, Assert.Single(await TimeQuestionsAsync(started.ExecutionId)).PbiId);
    }

    // An item counts as seen only by a run that is still going or that succeeded: any other end wakes the entry for it again.
    [Theory]
    [InlineData(RunOutcome.Success, false)]
    [InlineData(RunOutcome.Failed, true)]
    [InlineData(RunOutcome.Timeout, true)]
    [InlineData(RunOutcome.BudgetExceeded, true)]
    [InlineData(RunOutcome.RateLimited, true)]
    [InlineData(RunOutcome.Aborted, true)]
    [InlineData(RunOutcome.MaxTurns, true)]
    public async Task An_item_a_run_was_shown_wakes_the_entry_again_unless_that_run_still_goes_or_succeeded(RunOutcome outcome, bool wakes)
    {
        var started = await StartAsync();

        await SeedQuestionAsync(started, await SeedWorkerTaskAsync(started, ItemStatus.Open));
        await ShowOpenItemsAsync(started.RunId);

        var whileGoing = await WaivedAsync(started.EntryId);

        await EndRunAsync(started.RunId, outcome);

        Assert.Null(whileGoing);
        Assert.Equal(wakes ? started.ExecutionId : null, await WaivedAsync(started.EntryId));
    }

    // A later run that fails takes nothing from what a successful run had seen.
    [Fact]
    public async Task An_item_a_successful_run_saw_stays_seen_when_a_later_run_that_was_shown_it_fails()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);

        await SeedQuestionAsync(started, worker);
        await ShowOpenItemsAsync(started.RunId);
        await EndRunAsync(started.RunId, RunOutcome.Success);

        var later = await AddRunAsync(started.EntryId);

        await ShowOpenItemsAsync(later);
        await EndRunAsync(later, RunOutcome.Failed);

        Assert.Null(await WaivedAsync(started.EntryId));
    }

    // Whatever the runner does with a woken run (its claim fails, or it never asks and still succeeds), an item wakes the entry three times.
    [Theory]
    [InlineData(RunOutcome.Failed, false)]
    [InlineData(RunOutcome.Success, false)]
    [InlineData(RunOutcome.Failed, true)]
    public async Task An_item_wakes_the_entry_for_three_runs_at_most_and_then_waits_for_a_person_with_the_reason(RunOutcome outcome, bool isShown)
    {
        var (started, question) = await StartWaitingEntryAsync();
        var claims = new List<bool>();

        for (var attempt = 0; attempt < ItemRuns + 2; attempt++)
            claims.Add(await WakeAndRunAsync(started.EntryId, outcome, isShown));

        var held = (await LoadAsync(started.EntryId)).HeldBy;

        Assert.Equal([true, true, true, false, false], claims);
        Assert.Contains(question, held);
        Assert.Contains($"Continue {started.EntryId}", held);
    }

    // Nothing is used up while nothing runs: a claim no run followed, and a run the provider's usage limit stopped.
    [Fact]
    public async Task Claims_without_a_run_and_runs_a_usage_limit_stopped_use_none_of_an_items_wake_ups()
    {
        var (started, _) = await StartWaitingEntryAsync();
        var withoutRun = new List<bool>();
        var limited = new List<bool>();
        var failed = new List<bool>();

        for (var attempt = 0; attempt <= ItemRuns; attempt++)
            withoutRun.Add(await WakeWithoutRunAsync(started.EntryId));

        for (var attempt = 0; attempt <= ItemRuns; attempt++)
            limited.Add(await WakeAndRunAsync(started.EntryId, RunOutcome.RateLimited, isShown: true));

        for (var attempt = 0; attempt <= ItemRuns; attempt++)
            failed.Add(await WakeAndRunAsync(started.EntryId, RunOutcome.Failed, isShown: true));

        Assert.Equal([true, true, true, true], withoutRun);
        Assert.Equal([true, true, true, true], limited);
        Assert.Equal([true, true, true, false], failed);
    }

    // Runs that raise something new every time end too.
    [Fact]
    public async Task An_execution_wakes_its_entry_thirty_times_at_most_whatever_its_runs_raise()
    {
        var (started, _) = await StartWaitingEntryAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var claims = 0;

        for (var attempt = 0; attempt < ExecutionWakes + 2; attempt++)
        {
            await SeedQuestionAsync(started, worker);
            claims += await WakeAndRunAsync(started.EntryId, RunOutcome.Success, isShown: false) ? 1 : 0;
        }

        Assert.Equal(ExecutionWakes, claims);
        Assert.Contains("the most it allows", (await LoadAsync(started.EntryId)).HeldBy);
    }

    [Theory]
    [InlineData(RunOutcome.Success, 1)]
    [InlineData(RunOutcome.Failed, ItemRuns)]
    public async Task A_persons_Re_run_of_the_entry_shows_what_waits_again_and_gives_the_wake_ups_back(RunOutcome outcome, int runs)
    {
        var (started, _) = await StartWaitingEntryAsync();

        for (var attempt = 0; attempt < runs; attempt++)
            await WakeAndRunAsync(started.EntryId, outcome, isShown: true);

        var beforeRerun = await WakeAndRunAsync(started.EntryId, outcome, isShown: true);

        await host.Host.PostJson(new RerunRequest([new TaskRef(null, started.EntryId)]), "/api/tasks/rerun").Receive<RerunResult>();

        var afterRerun = await WakeAndRunAsync(started.EntryId, outcome, isShown: true);

        Assert.Equal((false, true), (beforeRerun, afterRerun));
    }

    [Fact]
    public async Task A_person_who_closes_an_item_while_it_is_being_closed_is_refused()
    {
        var started = await StartAsync();
        var question = await SeedQuestionAsync(started, await SeedWorkerTaskAsync(started, ItemStatus.Open));

        var status = await CloseDuringAnotherCloseAsync(question, () => StatusOfAsync(new CloseRequest(null, CloseDecision.Answer, "7 days", false), $"/api/items/{question}/close"));

        Assert.Equal(409, status);
        Assert.Equal((ItemStatus.Answered, FirstAnswer), ((await LoadAsync(question)).Status, (await LoadAsync(question)).Resolution));
    }

    [Fact]
    public async Task The_Coordinator_that_closes_an_item_while_it_is_being_closed_is_refused()
    {
        var started = await StartAsync();
        var question = await SeedQuestionAsync(started, await SeedWorkerTaskAsync(started, ItemStatus.Open));

        var status = await CloseDuringAnotherCloseAsync(question, async () => (await ResolveAsync(started.RunId, new CoordinatorResolveRequest(question, CoordinatorActions.Answer, Why, "30 days"))).Status);

        Assert.Equal(409, status);
        Assert.Equal((ItemStatus.Answered, FirstAnswer), ((await LoadAsync(question)).Status, (await LoadAsync(question)).Resolution));
        Assert.Empty(CoordinationData.Of((await LoadAsync(started.EntryId)).Data).Decisions);
    }

    // The other close holds the item's row, written but not committed, while `close` is sent; it commits once `close` waits for the row.
    private async Task<int> CloseDuringAnotherCloseAsync(string itemId, Func<Task<int>> close)
    {
        await using var scope = await ScopeAsync();
        await using var transaction = await scope.Db.Database.BeginTransactionAsync();

        await scope.Db.LocalItems.Where(item => item.Id == itemId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Answered).SetProperty(item => item.Resolution, FirstAnswer));

        var closing = Task.Run(close);

        await UntilARowIsWaitedForAsync();
        await transaction.CommitAsync();

        return await closing;
    }

    private async Task UntilARowIsWaitedForAsync()
    {
        await using var scope = await ScopeAsync();
        var deadline = DateTime.UtcNow + Timeout;
        var waiting = 0;

        while (waiting == 0 && DateTime.UtcNow < deadline)
        {
            await Task.Delay(100);
            waiting = await scope.Db.Database.SqlQuery<int>($"select count(*)::int as \"Value\" from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'").SingleAsync();
        }

        Assert.NotEqual(0, waiting);
    }

    private async Task<int> StatusOfAsync(object body, string url)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl(url);
            scenario.IgnoreStatusCode();
        });

        return result.Context.Response.StatusCode;
    }

    // An entry that has had its first run and waits for a worker's task, which waits for a question: only the wake-up starts it.
    private async Task<(CoordinatorTestRun Started, string Question)> StartWaitingEntryAsync()
    {
        var started = await StartAsync();
        var worker = await SeedWorkerTaskAsync(started, ItemStatus.Open);
        var question = await SeedQuestionAsync(started, worker);

        await WaitForAsync(worker, question);
        await WaitForAsync(started.EntryId, worker);
        await EndRunAsync(started.RunId);
        await SetStatusAsync(started.EntryId, ItemStatus.Open);

        return (started, question);
    }

    // One dispatch of the entry and, when it is claimed, the run the runner makes of it, ended with `outcome` and the task open again.
    private async Task<bool> WakeAndRunAsync(string entryId, RunOutcome outcome, bool isShown)
    {
        if (!await DispatchAsync(entryId))
            return false;

        var runId = await AddRunAsync(entryId);

        if (isShown)
            await ShowOpenItemsAsync(runId);

        await EndRunAsync(runId, outcome);
        await SetStatusAsync(entryId, ItemStatus.Open);

        return true;
    }

    // One dispatch of the entry whose claimed task goes back before any run of it began (the runner released it).
    private async Task<bool> WakeWithoutRunAsync(string entryId)
    {
        var isClaimed = await DispatchAsync(entryId);

        await SetStatusAsync(entryId, ItemStatus.Open);

        return isClaimed;
    }

    private async Task<bool> DispatchAsync(string taskId)
    {
        await SeedAgentsAsync(leadEnabled: true);
        await host.Host.Services.TrackActivity().Timeout(Timeout).DoNotAssertOnExceptionsDetected().ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async context => await context.InvokeAsync(new DispatchAgent(Lead, Explicit: true, TaskId: taskId))));
        await SeedAgentsAsync(leadEnabled: false);
        await ForgetSagaAsync(taskId);

        return (await LoadAsync(taskId)).Status == ItemStatus.InProgress;
    }

    // The runner here never answers: without its saga row the task can be dispatched again, as after a run's end.
    private async Task ForgetSagaAsync(string taskId)
    {
        await using var scope = await ScopeAsync();

        await scope.Db.Database.ExecuteSqlRawAsync($"delete from {WolverineTables.Schema}.{WolverineTables.AgentRunSagaTable} where id = {{0}}", taskId);
    }

    private async Task ShowOpenItemsAsync(long runId)
    {
        await host.Host.PostJson(new { }, $"/api/runs/{runId}/coordinator/open-items").Receive<CoordinatorOpenItems>();
    }

    private async Task<CoordinatorTestRun> StartAsync(string approval = RunConfigs.Auto, bool beginRun = true, string targetData = """{"createdBy":"user"}""")
    {
        var target = NewId("FT");

        await SeedTargetAsync(target, targetData);

        var definition = new FlowDefinitionInput(
            [new FlowNodeInput("lead", "agent", Lead, ItemKinds.Planning, "Coordinate {target}", 1, new FlowPosition(0, 0), Entry: true), new FlowNodeInput("work", "agent", Worker, ItemKinds.Research, "Research", 1, new FlowPosition(200, 0))],
            [new FlowEdgeInput("e1", "lead", "work", "optional")],
            Kind: FlowKinds.Orchestrated);
        var flow = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, $"Coordinate {target}", definition, Approval: approval), "/api/flows").Receive<SavedFlow>();
        var execution = await host.Host.PostJson(new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("task", null, target)), $"/api/flows/{flow!.Id}/run").Receive<FlowExecutionView>();

        return new CoordinatorTestRun(execution!.Id, target, beginRun ? await BeginRunAsync(target) : 0);
    }

    private async Task<(int Status, string Body)> ResolveAsync(long runId, CoordinatorResolveRequest request)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/coordinator/resolve");
            scenario.IgnoreStatusCode();
        });

        return (result.Context.Response.StatusCode, await result.ReadAsTextAsync());
    }

    private static string NewId(string prefix) => $"{prefix}{IdMark}{Guid.NewGuid():N}"[..22];

    private async Task SeedTargetAsync(string id, string data)
    {
        await using var scope = await ScopeAsync();

        scope.Db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Planning, Vault = PowerLoomHost.Vault, Title = "Coordinate the archive check", Body = "Find who archives orders", Status = ItemStatus.Open, Assignee = "agent:*", Data = data, HeldBy = "[]" });
        await scope.Db.SaveChangesAsync();
    }

    private async Task<string> SeedWorkerTaskAsync(CoordinatorTestRun started, ItemStatus status, string data = """{"flowNodeId":"work"}""")
    {
        await using var scope = await ScopeAsync();
        var id = NewId("XT");

        scope.Db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Research, FlowExecutionId = started.ExecutionId, ParentId = started.EntryId, Vault = PowerLoomHost.Vault, Title = "Find the writer", Status = status, Assignee = $"agent:{Worker}", Data = data, HeldBy = "[]" });
        await scope.Db.SaveChangesAsync();

        return id;
    }

    private async Task SetTargetPbiAsync(string taskId, int adoId)
    {
        await using var scope = await ScopeAsync();

        scope.Db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = $"Follow-up PBI {adoId}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await scope.Db.SaveChangesAsync();
        await scope.Db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.PbiId, adoId));
    }

    private async Task<PipelineStatus> PbiStatusAsync(int adoId)
    {
        await using var scope = await ScopeAsync();

        return (await scope.Db.WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId)).PipelineStatus;
    }

    private async Task<List<LocalItem>> TimeQuestionsAsync(string executionId)
    {
        await using var scope = await ScopeAsync();

        return await scope.Db.LocalItems.FromSql($"select * from local_item where data->'timeSpent'->>'executionId' = {executionId}").AsNoTracking().ToListAsync();
    }

    private Task<string> SeedQuestionAsync(CoordinatorTestRun started, string raisedBy) => SeedItemAsync(started, raisedBy, ItemKinds.Question, """{"options":["7 days","30 days"]}""");

    // An item for a person raised by a task of the execution: in it, as a run writes it, or (an access request) only under its parent task.
    private async Task<string> SeedItemAsync(CoordinatorTestRun started, string raisedBy, string kind, string data, bool inExecution = true)
    {
        await using var scope = await ScopeAsync();
        var id = NewId(kind == ItemKinds.Question ? "Q" : "HT");

        scope.Db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, FlowExecutionId = inExecution ? started.ExecutionId : null, ParentId = raisedBy, Vault = PowerLoomHost.Vault, Title = $"About {raisedBy}", Status = ItemStatus.Open, Assignee = "human", Data = data, HeldBy = "[]" });
        await scope.Db.SaveChangesAsync();

        return id;
    }

    // The task waits for the item, as a run's settlement leaves it: open, held, with the item in data.dependsOn.
    private async Task WaitForAsync(string taskId, string itemId)
    {
        await using var scope = await ScopeAsync();
        var task = await scope.Db.LocalItems.SingleAsync(item => item.Id == taskId);

        task.Data = ItemDataEdits.WithDependsOn(task.Data, [itemId]);
        task.HeldBy = JsonSerializer.Serialize(new[] { $"Waiting for {itemId}" });
        await scope.Db.SaveChangesAsync();
    }

    private async Task MarkBlockedAndSeenAsync(string taskId, long runId)
    {
        await using var scope = await ScopeAsync();

        await scope.Db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, ItemStatus.Blocked));
        await CoordinatorItems.MarkSeenAsync(scope.Db, [taskId], runId, CancellationToken.None);
    }

    // What the runner writes when a run of the task begins: the task in progress and a run that has not ended.
    private async Task<long> BeginRunAsync(string taskId)
    {
        await SetStatusAsync(taskId, ItemStatus.InProgress);

        return await AddRunAsync(taskId);
    }

    private async Task<long> AddRunAsync(string taskId)
    {
        await using var scope = await ScopeAsync();
        var run = new AgentRun { ItemId = taskId, Stage = Lead, Outcome = RunOutcome.Running };

        scope.Db.AgentRuns.Add(run);
        await scope.Db.SaveChangesAsync();

        return run.Id;
    }

    private async Task EndRunAsync(long runId, RunOutcome outcome = RunOutcome.Success)
    {
        await using var scope = await ScopeAsync();

        await scope.Db.AgentRuns.Where(run => run.Id == runId).ExecuteUpdateAsync(set => set.SetProperty(run => run.EndedAt, DateTime.UtcNow).SetProperty(run => run.Outcome, outcome));
    }

    private async Task SetStatusAsync(string taskId, ItemStatus status)
    {
        await using var scope = await ScopeAsync();

        await scope.Db.LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<string?> WaivedAsync(string taskId)
    {
        await using var scope = await ScopeAsync();

        return (await CoordinatorWake.CheckAsync(scope.Db, await scope.Db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId), CancellationToken.None)).WaivedExecution;
    }

    private async Task<List<string>> ReasonsAsync(string taskId, string? waivedExecution)
    {
        await using var scope = await ScopeAsync();
        var task = await scope.Db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId);

        return await TaskValidation.ValidateAsync(scope.Db, task, Lead, [TaskValidation.HumanItems], false, waivedExecution, CancellationToken.None);
    }

    private async Task<List<string>> OpenDependenciesAsync(string taskId)
    {
        await using var scope = await ScopeAsync();

        return await TaskDependencies.OpenDependenciesAsync(scope.Db, await scope.Db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == taskId), CancellationToken.None);
    }

    private async Task<FlowAdvanceResult> AdvanceAsync(string executionId)
    {
        await using var scope = await ScopeAsync();

        return await scope.Services.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        await using var scope = await ScopeAsync();

        return await scope.Db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<string?> LastActorAsync(string itemId)
    {
        await using var scope = await ScopeAsync();

        return await scope.Db.StatusHistories.AsNoTracking().Where(row => row.EntityId == itemId).OrderByDescending(row => row.Id).Select(row => row.Actor).FirstOrDefaultAsync();
    }

    private async Task SeedAgentsAsync(bool leadEnabled)
    {
        await using var scope = await ScopeAsync();

        await SeedAgentAsync(scope.Db, Lead, leadEnabled, [ItemKinds.Planning]);
        await SeedAgentAsync(scope.Db, Worker, enabled: false, [ItemKinds.Research]);
    }

    private static Task SeedAgentAsync(PowerLoomDbContext db, string id, bool enabled, string[] handles)
    {
        var definition = JsonSerializer.Serialize(new { id, label = id, enabled, handles, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        return db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({id}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }


    private Task<CoordinatorTestScope> ScopeAsync() => Task.FromResult(new CoordinatorTestScope(host.Host.Services.CreateAsyncScope()));
}
