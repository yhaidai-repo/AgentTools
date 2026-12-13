using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs.Handlers;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

// Single write API, stage 1b: the items a run commits (tasks, questions, human tasks, findings, hand-offs, follow-ups, refinement,
// repo questions) are numbered and placed by PowerLoom, in one step per run, atomic and journaled.
[Collection(PowerLoomCollection.Name)]
public sealed class ItemsOutputTests(PowerLoomHost host)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task Tasks_are_numbered_per_pbi_in_order_and_a_later_one_names_an_earlier_one_by_alias()
    {
        var (runId, parent) = await SeedAsync(780001);
        var answer = await PostAsync(runId, Step(runId, "tasks", Items(Agent("new:1", 780001, parent, "research", "AT", []), Agent("new:2", 780001, parent, "planning", "DT", ["new:1"]))));
        var ids = IdsOf(answer);

        Assert.Equal(["AT-780001-001", "DT-780001-001"], ids);
        Assert.Equal(["AT-780001-001"], DependsOn(await LoadAsync(ids[1])));
        Assert.Equal(ids, answer.Lines);
        Assert.Equal(parent, (await LoadAsync(ids[0])).ParentId);
        Assert.Equal(runId, (await LoadAsync(ids[0])).CreatedByRun);
    }

    [Fact]
    public async Task A_repeated_step_returns_the_same_ids_and_writes_nothing_twice_and_a_refused_item_takes_the_step_back()
    {
        var (runId, parent) = await SeedAsync(780002);
        var request = Step(runId, "tasks", Items(Agent("new:1", 780002, parent, "research", "AT", [])));

        var first = await PostAsync(runId, request);
        var again = await PostAsync(runId, Step(runId, "tasks", Items(Agent("new:1", 780002, parent, "research", "AT", []) with { Title = "Changed" })));

        Assert.True(again.Replayed);
        Assert.Equal(IdsOf(first), IdsOf(again));
        Assert.Equal(1, await CountAsync($"select count(*) from local_item where pbi_id = 780002 and kind = 'research'"));

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "refused", Items(Agent(null, 780002, parent, "research", "AT", []), Agent(null, 780002, parent, "research", "AT", []) with { Status = "nonsense" }))).ToUrl($"/api/runs/{runId}/outputs");
            scenario.IgnoreStatusCode();
        });

        Assert.Equal(1, await CountAsync("select count(*) from local_item where pbi_id = 780002 and kind = 'research'"));
    }

    [Fact]
    public async Task A_hand_off_is_recorded_with_its_item_and_a_question_on_auto_is_answered_and_closes_it()
    {
        var (runId, parent) = await SeedAsync(780003);
        var question = Agent(null, 780003, parent, "question", "Q", []) with
        {
            Assignee = "human",
            Handoff = new ItemHandoffSpec(parent, "planner", "question", "ask", "answer", "Which way?", Element(new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() })),
            AutoAnswer = new ItemAutoAnswer("Auto: took the recommended option", Element(new { assumption = new { option = "A", by = "auto" }, answer = new { by = "auto" } })),
        };

        var ids = IdsOf(await PostAsync(runId, Step(runId, "question", Items(question))));
        var item = await LoadAsync(ids[0]);

        Assert.Equal(ItemStatus.Answered, item.Status);
        Assert.Equal("Auto: took the recommended option", item.Resolution);
        Assert.Contains("\"assumption\"", item.Data);
        Assert.Equal("closed", await TextAsync($"select status from handoff where to_item_id = '{ids[0]}'"));
        Assert.Equal(1, await CountAsync($"select count(*) from status_history where entity_id = '{ids[0]}' and to_status = 'answered' and actor = 'auto'"));
    }

    [Fact]
    public async Task A_review_approved_on_auto_is_done_with_the_decision_its_gate_reads_and_a_dependent_task_may_start()
    {
        var (runId, parent) = await SeedAsync(780097);
        var form = new { fields = new object[] { new { id = "decision", label = "Review the plan", kind = "select", options = new[] { "Approve", "Request changes" }, required = true }, new { id = "facts", label = "Check the facts", kind = "select", options = new[] { "OK", "Correct" } } } };
        var review = Agent("new:1", 780097, parent, "human", "HT", []) with
        {
            Assignee = "human",
            Data = Element(new { form }),
            Handoff = new ItemHandoffSpec(parent, "planner", "human", "review", "approve", "The plan", Element(new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() })),
            AutoAnswer = new ItemAutoAnswer("Auto: took the suggested default", Element(new { answer = new { values = new { decision = "Approve", facts = "OK" }, comment = "Auto: took the suggested default", by = "auto" } })),
        };
        var build = Agent("new:2", 780097, parent, "planning", "DT", ["new:1"]);

        var ids = IdsOf(await PostAsync(runId, Step(runId, "review", Items(review, build))));
        var item = await LoadAsync(ids[0]);
        var dependent = await LoadAsync(ids[1]);
        var refusals = await DbAsync(db => HandoffGates.RefusalsAsync(db, dependent, CancellationToken.None));

        Assert.Equal(ItemStatus.Done, item.Status);
        Assert.Equal("### 1. Review the plan\n\nApprove\n\n### 2. Check the facts\n\nOK\n\n### Note\n\nAuto: took the suggested default", item.Resolution);
        Assert.Equal("closed", await TextAsync($"select status from handoff where to_item_id = '{ids[0]}'"));
        Assert.Empty(refusals);
    }

    [Theory]
    [InlineData(780091, "open", false)]
    [InlineData(780092, "done", false)]
    [InlineData(780093, "open", true)]
    public async Task An_item_asking_for_the_approval_of_an_unpushed_build_is_refused_whatever_its_status_or_auto_answer(int pbiId, string status, bool autoAnswer)
    {
        var (runId, parent) = await SeedAsync(pbiId);
        var approval = ForPerson(pbiId, "human", "HT") with
        {
            Status = status,
            Data = Element(new { accessRequest = new { kind = "localStack", resource = "build of unpushed repo-a@0123456789ab", target = "0123456789abcdef" } }),
            AutoAnswer = autoAnswer ? new ItemAutoAnswer("Approve", Element(new { answer = new { by = "auto" } })) : null,
        };

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "approval", Items(approval))).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });

        Assert.Equal(0, await CountAsync($"select count(*) from local_item where pbi_id = {pbiId} and kind = 'human'"));
    }

    [Theory]
    [InlineData(780098, """{"steps":[{"action":"Add the repo","source":"powerloom","resource":"PBI repos"}]}""", "Step 1: source powerloom needs a target.")]
    [InlineData(780099, """{"steps":[{"action":"Raise it","source":"powerloom","resource":"Config","target":{"setting":"agent.option","agentId":"planning","value":25}}]}""", "Step 1: the target needs key.")]
    public async Task A_person_task_with_a_powerloom_step_without_a_valid_target_is_refused(int pbiId, string data, string problem)
    {
        var (runId, _) = await SeedAsync(pbiId);
        var task = ForPerson(pbiId, "human", "HT") with { Data = JsonDocument.Parse(data).RootElement.Clone() };

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "powerloom-step", Items(task))).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(System.Net.HttpStatusCode.BadRequest);
        });

        Assert.Contains(problem, await refused.ReadAsTextAsync());
        Assert.Equal(0, await CountAsync($"select count(*) from local_item where pbi_id = {pbiId} and kind = 'human'"));
    }

    [Fact]
    public async Task A_person_task_with_a_powerloom_step_and_its_target_is_written_with_the_target()
    {
        var (runId, _) = await SeedAsync(780094);
        var target = new { setting = "pbi.repos", adoId = 780094, add = new[] { "MobileApi" }, remove = Array.Empty<string>() };
        var task = ForPerson(780094, "human", "HT") with { Data = Element(new { steps = new[] { new { action = "Add the repo", source = "powerloom", resource = "PBI repos", target } } }) };

        var ids = IdsOf(await PostAsync(runId, Step(runId, "powerloom-target", Items(task))));
        var written = JsonDocument.Parse((await LoadAsync(ids[0])).Data!).RootElement.GetProperty("steps")[0].GetProperty("target");

        Assert.Equal(("pbi.repos", "MobileApi"), (written.GetProperty("setting").GetString(), written.GetProperty("add")[0].GetString()));

        // An open task of this PBI would show in the system status of every later test: close what this one opened.
        var opened = ids.ToArray();

        await DbAsync(db => db.Database.ExecuteSqlAsync($"update local_item set status = 'cancelled' where id = any({opened})"));
    }

    [Fact]
    public async Task An_item_with_another_access_request_is_still_written()
    {
        var (runId, parent) = await SeedAsync(780095);
        var item = ForPerson(780095, "human", "HT") with { Data = Element(new { accessRequest = new { kind = "localStack", resource = "start of repo-a" } }) };
        var other = ForPerson(780095, "human", "HT") with { Data = Element(new { accessRequest = new { kind = "sql", resource = "build of unpushed repo-a@0123456789ab" } }) };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "other-requests", Items(item, other))));

        Assert.Equal(2, ids.Count);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(ids[0])).Status);

        // The sql request is read by the system status of every later test in the shared database: close what this one opened.
        var opened = ids.ToArray();

        await DbAsync(db => db.Database.ExecuteSqlAsync($"update local_item set status = 'dismissed' where id = any({opened})"));
    }

    // What the TypeScript hosts send for a user action's approval (packages/agents userActions/approvals): a chat's question without a
    // run or a step, and the one use of an answer, taken as a step of run 0 that writes nothing and is "replayed" ever after.
    [Fact]
    public async Task A_chats_approval_question_needs_no_run_and_the_use_of_its_answer_is_taken_once()
    {
        var question = new
        {
            prefix = "Q", pbiId = (int?)null, kind = "question", vault = PowerLoomHost.Vault, parentId = (string?)null, title = "Approve the action publish", status = "open", assignee = "human",
            body = "May the chat run it?", data = new { actionApproval = new { action = "publish", requester = "chat:claude-code" } }, output = false, createdByRun = false,
        };
        var asked = new RunOutput("items", Element(new { executionId = (string?)null, items = new[] { question } }));
        var use = new RunOutput("items", Element(new { executionId = (string?)null, items = Array.Empty<object>() }));

        var id = Assert.Single(IdsOf(await PostAsync(0, new RunOutputsRequest(null, null, [asked]))));
        var step = new RunOutputsRequest(0, $"action-approval-use:{id}", [use]);
        var first = await PostAsync(0, step);
        var again = await PostAsync(0, step);

        Assert.Equal((ItemStatus.Open, null), ((await LoadAsync(id)).Status, (await LoadAsync(id)).ParentId));
        Assert.Equal((false, true), (first.Replayed, again.Replayed));
        Assert.Equal(1, await CountAsync($"select count(*) from agent_commit_step where root_run_id = 0 and step_key = 'action-approval-use:{id}'"));

        await DbAsync(db => db.LocalItems.Where(row => row.Id == id).ExecuteDeleteAsync());
    }

    [Fact]
    public async Task A_task_for_a_flow_node_is_made_once_and_the_next_hand_off_joins_it_waiting_for_the_sender_too()
    {
        var (runId, parent) = await SeedAsync(780004);
        var (otherRun, otherParent) = await SeedAsync(780005, "RT");

        await SeedItemAsync("PRED-780004-1", 780004, "{\"key\":\"pred-key\"}");

        var node = Agent(null, 780004, parent, "planning", "DT", []) with { Waits = [parent], Flow = FlowOf("node-key", ["pred-key"], null) };
        var created = IdsOf(await PostAsync(runId, Step(runId, "node", Items(node))));
        var task = await LoadAsync(created[0]);

        Assert.Equal("agent:flow-agent", task.Assignee);
        Assert.Equal([parent, "PRED-780004-1"], DependsOn(task));
        Assert.Contains("\"key\":\"node-key\"", task.Data!.Replace(" ", ""));

        var joiner = node with { Waits = [otherParent], Handoff = new ItemHandoffSpec(otherParent, "other", "agent", "continue", "none", "Goal", Element(new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() })) };
        var joined = await PostAsync(otherRun, Step(otherRun, "join", Items(joiner)));

        Assert.Equal(created, IdsOf(joined));
        Assert.Equal([parent, "PRED-780004-1", otherParent], DependsOn(await LoadAsync(created[0])));
        Assert.Equal(1, await CountAsync("select count(*) from local_item where pbi_id = 780004 and kind = 'planning'"));
        Assert.Equal(1, await CountAsync($"select count(*) from handoff where to_item_id = '{created[0]}'"));
        Assert.Contains(created[0], joined.Lines);
    }

    // Bug 9000019: a refinement follow-up's hand-off to planning met the flow's planning task in progress and must join it, not make a second one.
    [Theory]
    [InlineData(780018, ItemStatus.InProgress)]
    [InlineData(780019, ItemStatus.Blocked)]
    public async Task A_hand_off_to_a_node_whose_task_is_in_progress_or_blocked_joins_it_instead_of_making_another(int adoId, ItemStatus status)
    {
        var (runId, parent) = await SeedAsync(adoId, "RT");
        var nodeKey = $"busy-node-{adoId}";

        await SeedItemAsync($"DT-{adoId}-001", adoId, $"{{\"key\":\"{nodeKey}\"}}", status, ItemKinds.Planning);

        var handOff = Agent(null, adoId, parent, "planning", "DT", []) with { Waits = [parent], Flow = FlowOf(nodeKey, [], null) };
        var joined = await PostAsync(runId, Step(runId, "join", Items(handOff)));

        Assert.Equal([$"DT-{adoId}-001"], IdsOf(joined));
        Assert.Equal([parent], DependsOn(await LoadAsync($"DT-{adoId}-001")));
        Assert.Equal(1, await CountAsync($"select count(*) from local_item where pbi_id = {adoId} and kind = 'planning'"));
    }

    // P43: a sender that waits for the task it hands to must not be waited for in return.
    [Fact]
    public async Task A_hand_off_joining_a_task_that_the_sender_waits_on_does_not_add_the_circle()
    {
        var (runId, parent) = await SeedAsync(780120);
        var (otherRun, otherParent) = await SeedAsync(780121, "RT");

        try
        {
            var node = Agent(null, 780120, parent, "planning", "DT", []) with { Waits = [parent], Flow = FlowOf("circle-node-key", [], null) };
            var created = IdsOf(await PostAsync(runId, Step(runId, "node", Items(node))));

            await DbAsync(db => db.LocalItems.Where(row => row.Id == otherParent).ExecuteUpdateAsync(set => set.SetProperty(row => row.Data, $$"""{"dependsOn":["{{created[0]}}"]}""")));

            var joiner = node with { Waits = [otherParent], Handoff = new ItemHandoffSpec(otherParent, "other", "agent", "continue", "none", "Goal", Element(new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() })) };
            var joined = await PostAsync(otherRun, Step(otherRun, "join", Items(joiner)));

            Assert.Equal(created, IdsOf(joined));
            Assert.Equal([parent], DependsOn(await LoadAsync(created[0])));
            Assert.Contains($"Not waiting for {otherParent}: {otherParent} already waits for {created[0]}, so they would wait on each other", await TextAsync($"select outputs from agent_run where id = {otherRun}"));
        }
        finally
        {
            await ForgetAsync(780120);
            await ForgetAsync(780121);
            await DbAsync(db => db.WorkItems.Where(row => row.AdoId == 780120 || row.AdoId == 780121).ExecuteDeleteAsync());
        }
    }

    // A call that joins the node's task may name that task by alias, as one it depends on or one that asked: waiting for itself, it
    // would never start.
    [Fact]
    public async Task A_task_that_a_later_call_joins_never_waits_for_itself()
    {
        var (runId, parent) = await SeedAsync(780096);
        var node = Agent("new:1", 780096, parent, "planning", "DT", []) with { Waits = [], Flow = FlowOf("self-node-key", [], null) };
        var joiner = node with { Alias = "new:2", Waits = ["new:1", parent] };
        var asked = new RunOutput("item-dependencies", Element(new { itemIds = new[] { "new:2" }, add = new[] { "new:1" } }));

        var created = IdsOf(await PostAsync(runId, Step(runId, "tasks", Items(node, joiner), asked)));

        Assert.Equal(created[0], created[1]);
        Assert.Equal([parent], DependsOn(await LoadAsync(created[0])));
    }

    [Fact]
    public async Task A_node_whose_task_is_closed_gets_a_pinned_task_and_the_node_of_a_cancelled_execution_gets_nothing()
    {
        var (runId, parent) = await SeedAsync(780006);

        await SeedItemAsync("CLOSED-780006-1", 780006, "{\"key\":\"closed-key\"}", ItemStatus.Done);

        var pinned = Agent(null, 780006, parent, "planning", "DT", []) with { Waits = [parent], Flow = FlowOf("closed-key", [], null) };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "pinned", Items(pinned))));

        Assert.NotEqual("CLOSED-780006-1", ids[0]);
        Assert.Equal("agent:flow-agent", (await LoadAsync(ids[0])).Assignee);
        Assert.DoesNotContain("closed-key", (await LoadAsync(ids[0])).Data!);

        await SeedExecutionAsync("exec-cancelled-780006", "cancelled");

        var none = await PostAsync(runId, Step(runId, "cancelled", new RunOutput("items", Element(new { executionId = "exec-cancelled-780006", items = new[] { Agent(null, 780006, parent, "research", "AT", []) } }))));

        Assert.Empty(IdsOf(none));
        Assert.Equal(0, await CountAsync("select count(*) from local_item where id like 'AT-780006-%'"));

        await DbAsync(async db =>
        {
            await db.FlowExecutions.Where(execution => execution.FlowId == "items-test-flow").ExecuteDeleteAsync();
            await db.Flows.Where(flow => flow.Id == "items-test-flow").ExecuteDeleteAsync();

            return 0;
        });
    }

    [Fact]
    public async Task A_follow_up_joins_the_open_task_of_its_kind_instead_of_making_another_and_a_unique_key_is_made_once()
    {
        var (runId, parent) = await SeedAsync(780007);

        await SeedItemAsync("RT-780007-900", 780007, "{}", ItemStatus.Open, ItemKinds.Refinement);

        var followUp = Agent(null, 780007, null, "refinement", "RT", []) with { Attach = new ItemAttachSpec("refinement", parent), Handoff = new ItemHandoffSpec(parent, "refiner", "agent", "continue", "none", "Again", Element(new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() })) };
        var joined = await PostAsync(runId, Step(runId, "follow-up", Items(followUp)));

        Assert.Equal(["RT-780007-900"], IdsOf(joined));
        Assert.Empty(joined.Lines);
        Assert.Equal(1, await CountAsync("select count(*) from handoff where to_item_id = 'RT-780007-900'"));

        var keyed = Agent(null, 780007, parent, "human", "HT", []) with { Kind = "human", Assignee = "human", UniqueKey = true, Data = Element(new { key = "git-identity" }) };

        var first = IdsOf(await PostAsync(runId, Step(runId, "key-1", Items(keyed))));
        var second = await PostAsync(runId, Step(runId, "key-2", Items(keyed)));

        Assert.Single(first);
        Assert.Equal([], IdsOf(second));
    }

    [Fact]
    public async Task The_refinement_is_saved_with_the_follow_up_tasks_in_one_step_and_a_save_that_fails_takes_them_back()
    {
        var (runId, parent) = await SeedAsync(780008);
        var follow = Agent("new:1", 780008, parent, "research", "AT", []);
        var refinement = new RunOutput("refinement", Element(new { pbiId = 780008, summary = "S", scopeIn = new[] { "a" }, scopeOut = Array.Empty<string>(), acGaps = Array.Empty<string>(), dependencies = new[] { "new:1" }, repos = Array.Empty<string>(), assumptions = Array.Empty<string>(), relevantDocs = Array.Empty<string>(), docsRead = Array.Empty<string>(), skills = Array.Empty<string>(), details = (object?)null }));
        var failing = new RunOutput("refinement", Element(new { pbiId = 999999, summary = "S", scopeIn = Array.Empty<string>(), scopeOut = Array.Empty<string>(), acGaps = Array.Empty<string>(), dependencies = Array.Empty<string>(), repos = Array.Empty<string>(), assumptions = Array.Empty<string>(), relevantDocs = Array.Empty<string>(), docsRead = Array.Empty<string>(), skills = Array.Empty<string>() }));

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "refinement", Items(follow), failing)).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.NotFound);
        });

        Assert.Equal(0, await CountAsync("select count(*) from local_item where pbi_id = 780008 and kind = 'research'"));

        var saved = await PostAsync(runId, Step(runId, "refinement-ok", Items(follow), refinement));

        Assert.Equal(["AT-780008-001", "PBI-780008-refinement v1"], saved.Lines);

        var row = await DbAsync(db => db.Refinements.AsNoTracking().SingleAsync(r => r.PbiId == 780008));

        Assert.Contains("AT-780008-001", row.Dependencies);
    }

    [Fact]
    public async Task The_repo_question_is_asked_once_per_key_and_replaces_an_open_one_when_the_list_changes()
    {
        var (runId, _) = await SeedAsync(780009);
        await SeedReposAsync("repo-a-780009", "repo-b-780009");

        var first = await PostAsync(runId, Step(runId, "repos-1", Confirm(780009, "repo-a-780009")));
        var question = Assert.Single(first.Lines);

        Assert.Equal(780009, (await LoadAsync(question)).PbiId);
        Assert.Contains("repos:repo-a-780009", (await LoadAsync(question)).Data);
        Assert.Equal(question, await TextAsync("select question_id from pbi_repo where pbi_id = 780009"));

        var again = await PostAsync(runId, Step(runId, "repos-2", Confirm(780009, "repo-a-780009")));

        Assert.Empty(again.Lines);

        var changed = await PostAsync(runId, Step(runId, "repos-3", Confirm(780009, "repo-a-780009", "repo-b-780009")));

        Assert.NotEqual(question, Assert.Single(changed.Lines));
        Assert.Equal(ItemStatus.Dismissed, (await LoadAsync(question)).Status);
    }

    [Fact]
    public async Task The_repo_question_of_a_run_of_a_flow_step_belongs_to_that_task_and_its_flow_execution()
    {
        var (_, step) = await SeedAsync(780031);

        await SeedReposAsync("repo-a-780031");
        await SeedExecutionAsync("exec-repo-780031", "running");
        await DbAsync(async db => await db.LocalItems.Where(row => row.Id == step).ExecuteUpdateAsync(set => set.SetProperty(row => row.FlowExecutionId, "exec-repo-780031")));

        var runId = await SeedRunOfAsync(780031, step);
        var question = Assert.Single((await PostAsync(runId, Step(runId, "repos", Confirm(780031, "repo-a-780031")))).Lines);
        var stored = await LoadAsync(question);

        Assert.Equal((step, "exec-repo-780031"), (stored.ParentId, stored.FlowExecutionId));

        await DbAsync(async db =>
        {
            await db.PbiRepos.Where(row => row.PbiId == 780031).ExecuteDeleteAsync();
            await db.LocalItems.Where(row => row.ParentId == step).ExecuteDeleteAsync();
            await db.AgentRuns.Where(run => run.ItemId == step).ExecuteDeleteAsync();
            await db.LocalItems.Where(row => row.FlowExecutionId == "exec-repo-780031").ExecuteDeleteAsync();
            await db.FlowExecutions.Where(execution => execution.FlowId == "items-test-flow").ExecuteDeleteAsync();
            await db.Flows.Where(flow => flow.Id == "items-test-flow").ExecuteDeleteAsync();

            return 0;
        });
    }

    [Fact]
    public async Task The_repo_question_of_a_run_outside_a_flow_belongs_to_the_task_only()
    {
        var (_, task) = await SeedAsync(780032);

        await SeedReposAsync("repo-a-780032");

        var runId = await SeedRunOfAsync(780032, task);
        var question = Assert.Single((await PostAsync(runId, Step(runId, "repos", Confirm(780032, "repo-a-780032")))).Lines);
        var stored = await LoadAsync(question);

        Assert.Equal((task, null), (stored.ParentId, stored.FlowExecutionId));
    }

    [Fact]
    public async Task The_repo_question_of_an_output_with_no_run_has_no_parent_and_no_execution()
    {
        await SeedAsync(780033);
        await SeedReposAsync("repo-a-780033");

        var applied = await DbAsync(async db => await new RepoConfirmationOutputHandler().ApplyAsync(new OutputContext(0, db), Confirm(780033, "repo-a-780033").Payload, CancellationToken.None));
        var question = Assert.Single(applied.Value!.Lines);
        var stored = await LoadAsync(question);

        Assert.Equal((null, null), (stored.ParentId, stored.FlowExecutionId));
    }

    [Fact]
    public async Task A_human_task_from_the_run_of_a_flow_step_takes_that_step_as_parent_and_its_flow_execution()
    {
        var (runId, step) = await SeedStepRunAsync(780041, "exec-person-780041", "running");
        var ids = IdsOf(await PostAsync(runId, Step(runId, "person", Items(ForPerson(780041, "human", "HT")))));
        var stored = await LoadAsync(ids[0]);

        Assert.Equal((step, "exec-person-780041"), (stored.ParentId, stored.FlowExecutionId));

        await ForgetAsync(780041);
    }

    [Fact]
    public async Task A_question_from_a_run_outside_a_flow_takes_the_task_as_parent_only_and_work_for_agents_is_left_as_it_is()
    {
        var (runId, task) = await SeedStepRunAsync(780042, null, null);
        var agentTask = Agent(null, 780042, null, "research", "AT", []);
        var ids = IdsOf(await PostAsync(runId, Step(runId, "question", Items(ForPerson(780042, "question", "Q"), agentTask))));
        var question = await LoadAsync(ids[0]);
        var research = await LoadAsync(ids[1]);

        Assert.Equal((task, null), (question.ParentId, question.FlowExecutionId));
        Assert.Equal((null, null), (research.ParentId, research.FlowExecutionId));

        await ForgetAsync(780042);
    }

    [Fact]
    public async Task What_the_caller_set_wins_over_the_runs_task_and_execution()
    {
        var (runId, _) = await SeedStepRunAsync(780043, "exec-run-780043", "running");

        await SeedExecutionAsync("exec-given-780043", "running");

        var given = ForPerson(780043, "human", "HT") with { ParentId = "XT-780043-900", FlowExecutionId = "exec-given-780043" };
        var onlyParent = ForPerson(780043, "question", "Q") with { ParentId = "XT-780043-900" };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "explicit", Items(given, onlyParent))));
        var kept = await LoadAsync(ids[0]);
        var completed = await LoadAsync(ids[1]);

        Assert.Equal(("XT-780043-900", "exec-given-780043"), (kept.ParentId, kept.FlowExecutionId));
        Assert.Equal(("XT-780043-900", "exec-run-780043"), (completed.ParentId, completed.FlowExecutionId));

        await ForgetAsync(780043);
    }

    [Fact]
    public async Task An_output_with_no_run_keeps_its_parent_and_execution_as_given()
    {
        var (_, task) = await SeedStepRunAsync(780044, "exec-none-780044", "running");
        var bare = ForPerson(780044, "human", "HT") with { CreatedByRun = false };
        var withParent = ForPerson(780044, "question", "Q") with { CreatedByRun = false, ParentId = task };
        var answer = await PostAsync(0, new RunOutputsRequest(null, null, [Items(bare, withParent)]));
        var first = await LoadAsync(IdsOf(answer)[0]);
        var second = await LoadAsync(IdsOf(answer)[1]);

        Assert.Equal((null, null), (first.ParentId, first.FlowExecutionId));
        Assert.Equal((task, null), (second.ParentId, second.FlowExecutionId));

        await ForgetAsync(780044);
    }

    [Theory]
    [InlineData("cancelled")]
    [InlineData("done")]
    [InlineData("failed")]
    public async Task A_finished_or_cancelled_execution_is_not_inherited_and_the_item_keeps_the_parent(string status)
    {
        var (runId, step) = await SeedStepRunAsync(780045, $"exec-{status}-780045", status);
        var ids = IdsOf(await PostAsync(runId, Step(runId, "finished", Items(ForPerson(780045, "human", "HT")))));
        var stored = await LoadAsync(ids[0]);

        Assert.Equal((step, null), (stored.ParentId, stored.FlowExecutionId));

        await ForgetAsync(780045);
    }

    [Fact]
    public async Task Items_that_carry_the_work_on_wait_for_the_items_asked_and_earlier_results_are_superseded()
    {
        var (runId, parent) = await SeedAsync(780010);
        var asked = Agent("new:1", 780010, parent, "question", "Q", []) with { Assignee = "human" };
        var receiver = Agent("new:2", 780010, parent, "planning", "DT", []);

        await SeedItemAsync("RR-780010-OLD", 780010, "{}", ItemStatus.Final, ItemKinds.ResearchResult, parent);

        var answer = await PostAsync(runId, Step(runId, "deps", Items(asked, receiver), new RunOutput("item-dependencies", Element(new { itemIds = new[] { "new:2" }, add = new[] { "new:1" } })), Items(Agent("@item.result", 780010, parent, "research-result", "RR", []) with { Status = "final" }), new RunOutput("supersede-results", Element(new { taskId = parent, keepId = "@item.result", actor = "agent:research" }))));
        var ids = IdsOf(answer);

        Assert.Equal(["Q-780010-001"], DependsOn(await LoadAsync(ids[1])));
        Assert.Equal(ItemStatus.Superseded, (await LoadAsync("RR-780010-OLD")).Status);
        Assert.Equal(ItemStatus.Final, (await LoadAsync("RR-780010-001")).Status);
    }

    [Fact]
    public async Task A_finding_is_numbered_across_the_app_and_the_users_submit_saves_their_version_and_marks_it_in_progress()
    {
        var (runId, parent) = await SeedAsync(780011);
        var finding = Agent(null, 780011, parent, "finding", "F", []) with { Kind = "finding", Assignee = "human", Output = false, GlobalNumber = true, Data = Element(new { type = "issue", project = "PowerLoom", impact = "old" }) };

        var id = IdsOf(await PostAsync(runId, Step(runId, "findings", Items(finding))))[0];

        Assert.Matches(@"^F-\d+$", id);

        var request = new RunOutput("finding-submit", Element(new { itemId = id, adoId = 780011, type = "question", project = "powerloom", title = "Final title", text = "Final text", impact = (string?)null, action = "Do it", evidence = new[] { "a" }, @default = new[] { "d" }, options = new[] { "x" } }));

        await PostAsync(0, new RunOutputsRequest(null, null, [request]));

        var submitted = await LoadAsync(id);

        Assert.Equal((ItemStatus.InProgress, "Final title", "Final text"), (submitted.Status, submitted.Title, submitted.Body));
        Assert.DoesNotContain("impact", submitted.Data);
        Assert.Equal("Do it", JsonDocument.Parse(submitted.Data!).RootElement.GetProperty("action").GetString());

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new RunOutputsRequest(null, null, [request])).ToUrl("/api/runs/0/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });
    }

    [Fact]
    public async Task A_commit_that_began_under_the_old_per_task_journal_is_refused_instead_of_made_again()
    {
        var (runId, parent) = await SeedAsync(780012);

        await DbAsync(db => db.Database.ExecuteSqlAsync($"insert into agent_commit_step(root_run_id, step_key, result) values ({runId}, 'task:0123abcd', '{{}}'::jsonb)"));

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(Step(runId, "tasks", Items(Agent("new:1", 780012, parent, "research", "AT", [])))).ToUrl($"/api/runs/{runId}/outputs");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });

        Assert.Equal(0, await CountAsync("select count(*) from local_item where id like 'AT-780012-%'"));

        var (otherRun, otherParent) = await SeedAsync(780013);

        Assert.Single(IdsOf(await PostAsync(otherRun, Step(otherRun, "tasks", Items(Agent("new:1", 780013, otherParent, "research", "AT", []))))));
    }

    [Fact]
    public async Task Two_steps_asking_for_the_same_unique_key_at_once_make_one_item_and_neither_fails()
    {
        var (runId, parent) = await SeedAsync(780014);
        var keyed = Agent(null, 780014, parent, "human", "HT", []) with { Kind = "human", Assignee = "human", UniqueKey = true, Data = Element(new { key = "git-identity" }) };

        var answers = await Task.WhenAll(Enumerable.Range(0, 6).Select(index => PostAsync(runId, Step(runId, $"identity-{index}", Items(keyed)))));

        Assert.Equal(1, answers.Count(answer => IdsOf(answer).Count == 1));
        Assert.Equal(1, await CountAsync("select count(*) from local_item where pbi_id = 780014 and data->>'key' = 'git-identity'"));
    }

    [Fact]
    public async Task Steps_handing_off_to_the_same_nodes_in_opposite_orders_all_finish()
    {
        var (runId, parent) = await SeedAsync(780015);
        var tasks = Enumerable.Range(0, 8).Select(round => (Run: round, Forward: round % 2 == 0)).ToList();
        var steps = tasks.Select(async pair =>
        {
            var first = Agent(null, 780015, parent, "planning", "DT", []) with { Flow = FlowOf($"dead-a-{pair.Run / 2}", [], null) };
            var second = Agent(null, 780015, parent, "planning", "DT", []) with { Flow = FlowOf($"dead-b-{pair.Run / 2}", [], null) };
            var order = pair.Forward ? new[] { first, second } : new[] { second, first };

            return await PostAsync(runId, Step(runId, $"opposite-{pair.Run}", Items(order)));
        });

        var answers = await Task.WhenAll(steps);

        Assert.All(answers, answer => Assert.Equal(2, IdsOf(answer).Count));
        Assert.Equal(8, await CountAsync("select count(*) from local_item where pbi_id = 780015 and data->>'key' like 'dead-%'"));
    }

    [Fact]
    public async Task A_cancelled_execution_leaves_no_follow_up_and_no_dependency_naming_a_task_that_was_never_made()
    {
        var (runId, parent) = await SeedAsync(780016);

        await SeedExecutionAsync("exec-cancelled-780016", "cancelled");

        var tasks = new RunOutput("items", Element(new { executionId = "exec-cancelled-780016", items = new[] { Agent("new:1", 780016, parent, "question", "Q", []) with { Assignee = "human" }, Agent("new:2", 780016, parent, "research", "AT", []) } }));
        var refinement = new RunOutput("refinement", Element(new { pbiId = 780016, summary = "S", scopeIn = Array.Empty<string>(), scopeOut = Array.Empty<string>(), acGaps = Array.Empty<string>(), dependencies = new[] { "new:1" }, repos = Array.Empty<string>(), assumptions = Array.Empty<string>(), relevantDocs = Array.Empty<string>(), docsRead = Array.Empty<string>(), skills = Array.Empty<string>() }));
        var followUp = Agent(null, 780016, null, "refinement", "RT", []) with { Body = "Starts once new:1, new:2 are closed", Data = Element(new { dependsOn = new[] { "new:1", "new:2" } }), Attach = new ItemAttachSpec("refinement", parent) };
        var dependencies = new RunOutput("item-dependencies", Element(new { itemIds = new[] { "new:2" }, add = new[] { "new:1" } }));

        var answer = await PostAsync(runId, Step(runId, "refinement", tasks, refinement, Items(followUp), dependencies));

        Assert.Equal(["PBI-780016-refinement v1"], answer.Lines);
        Assert.Equal(0, await CountAsync("select count(*) from local_item where pbi_id = 780016 and id <> '" + parent + "'"));

        await DbAsync(async db =>
        {
            await db.FlowExecutions.Where(execution => execution.FlowId == "items-test-flow").ExecuteDeleteAsync();
            await db.Flows.Where(flow => flow.Id == "items-test-flow").ExecuteDeleteAsync();

            return 0;
        });
    }

    [Fact]
    public async Task An_item_of_a_flow_execution_keeps_the_execution_in_its_column_never_in_its_data()
    {
        var (runId, parent) = await SeedAsync(780017);

        await SeedExecutionAsync("exec-column-780017", "running");

        var item = Agent(null, 780017, parent, "research", "AT", []) with { FlowExecutionId = "exec-column-780017", Data = Element(new { flowNodeId = "node" }) };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "column", Items(item))));
        var stored = await LoadAsync(ids[0]);

        Assert.Equal("exec-column-780017", stored.FlowExecutionId);
        Assert.DoesNotContain("flowExecutionId", stored.Data);

        await DbAsync(async db =>
        {
            await db.LocalItems.Where(row => row.FlowExecutionId == "exec-column-780017").ExecuteDeleteAsync();
            await db.FlowExecutions.Where(execution => execution.FlowId == "items-test-flow").ExecuteDeleteAsync();
            await db.Flows.Where(flow => flow.Id == "items-test-flow").ExecuteDeleteAsync();

            return 0;
        });
    }

    // KI-063: a refinement rerun a worker made got no model, so it ran on the agent's own while the flow was set to another.
    [Fact]
    public async Task An_agent_task_a_run_writes_takes_the_model_of_the_runs_task_unless_it_has_its_own()
    {
        var (runId, task) = await SeedModelRunAsync(780130, "{\"runModel\":{\"model\":\"gpt-6.1-sol\",\"effort\":\"high\"}}");
        var own = Agent(null, 780130, task, "research", "AT", []) with { Assignee = "agent:research", Data = Element(new { dependsOn = Array.Empty<string>(), runModel = new { model = "claude-haiku-5-5" } }) };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "model", Items(Agent(null, 780130, task, "refinement", "RT", []) with { Assignee = "agent:refinement" }, own))));

        Assert.Equal("gpt-6.1-sol", RunModelOf(await LoadAsync(ids[0])).GetProperty("model").GetString());
        Assert.Equal("high", RunModelOf(await LoadAsync(ids[0])).GetProperty("effort").GetString());
        Assert.Equal("claude-haiku-5-5", RunModelOf(await LoadAsync(ids[1])).GetProperty("model").GetString());

        await ForgetAsync(780130);
    }

    [Fact]
    public async Task A_question_gets_no_model_and_a_flow_nodes_own_task_keeps_what_the_placement_gave_it()
    {
        var (runId, task) = await SeedModelRunAsync(780131, "{\"runModel\":{\"model\":\"gpt-6.1-sol\"}}");
        var question = Agent(null, 780131, task, "question", "Q", []) with { Assignee = "human" };
        var node = Agent(null, 780131, task, "planning", "DT", []) with { Flow = FlowOf("model-node-key", [], null) };
        var pinned = Agent(null, 780131, task, "planning", "DT", []) with { Flow = FlowOf("model-pinned-key", [], null) with { Joins = false } };
        var ids = IdsOf(await PostAsync(runId, Step(runId, "placed", Items(question, node, pinned))));

        Assert.DoesNotContain("runModel", (await LoadAsync(ids[0])).Data);
        Assert.DoesNotContain("runModel", (await LoadAsync(ids[1])).Data);
        Assert.Equal("gpt-6.1-sol", RunModelOf(await LoadAsync(ids[2])).GetProperty("model").GetString());

        await ForgetAsync(780131);
    }

    [Fact]
    public async Task A_run_whose_task_has_no_model_leaves_the_agent_task_without_one()
    {
        var (runId, task) = await SeedModelRunAsync(780132, "{}");
        var ids = IdsOf(await PostAsync(runId, Step(runId, "none", Items(Agent(null, 780132, task, "refinement", "RT", []) with { Assignee = "agent:refinement" }))));

        Assert.DoesNotContain("runModel", (await LoadAsync(ids[0])).Data);

        await ForgetAsync(780132);
    }

    private async Task<(long RunId, string TaskId)> SeedModelRunAsync(int adoId, string taskData)
    {
        var (_, task) = await SeedAsync(adoId);

        await DbAsync(async db => await db.LocalItems.Where(row => row.Id == task).ExecuteUpdateAsync(set => set.SetProperty(row => row.Data, taskData)));

        return (await SeedRunOfAsync(adoId, task), task);
    }

    private static JsonElement RunModelOf(LocalItem item) => JsonDocument.Parse(item.Data!).RootElement.GetProperty("runModel");

    private static ItemSpec Agent(string? alias, int pbiId, string? parent, string kind, string prefix, List<string> dependsOn)
    {
        return new ItemSpec(alias, prefix, pbiId, kind, null, parent, "A task", "open", "any", "Body", Element(new { dependsOn }), true, true, false, null, null, null, null, null);
    }

    private static ItemFlowSpec FlowOf(string nodeKey, List<string> predecessorKeys, string? approvalFrom)
    {
        return new ItemFlowSpec(true, nodeKey, predecessorKeys, approvalFrom, "agent:flow-agent", Element(new { key = nodeKey, flowNodeId = "node" }), Element(new { flowRound = 1 }));
    }

    private static RunOutput Items(params ItemSpec[] items) => new("items", Element(new { executionId = (string?)null, items }));

    private static RunOutput Confirm(int pbiId, params string[] names) => new("repo-confirmation", Element(new { pbiId, names, documented = new Dictionary<string, string>() }));

    private static JsonElement Element(object value) => JsonSerializer.SerializeToElement(value, Json);

    private static RunOutputsRequest Step(long runId, string stepKey, params RunOutput[] outputs) => new(runId, stepKey, [.. outputs]);

    private static List<string> IdsOf(RunOutputsResult answer) => answer.Results[0].GetProperty("ids").EnumerateArray().Where(id => id.ValueKind == JsonValueKind.String).Select(id => id.GetString()!).ToList();

    private static List<string> DependsOn(LocalItem item) => JsonDocument.Parse(item.Data!).RootElement.GetProperty("dependsOn").EnumerateArray().Select(id => id.GetString()!).ToList();

    private async Task<RunOutputsResult> PostAsync(long runId, RunOutputsRequest request)
    {
        var response = await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));

        return response.ReadAsJson<RunOutputsResult>()!;
    }

    private async Task<(long RunId, string TaskId)> SeedAsync(int adoId, string prefix = "XT")
    {
        return await DbAsync(async db =>
        {
            var taskId = $"{prefix}-{adoId}-900";

            if (!await db.WorkItems.AnyAsync(row => row.AdoId == adoId))
                db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "A PBI", AdoState = "Committed", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

            db.LocalItems.Add(new LocalItem { Id = taskId, Kind = ItemKinds.Test, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Parent", Status = ItemStatus.InProgress, Assignee = "agent:parent", HeldBy = "[]" });

            var run = new AgentRun { PbiId = adoId, Stage = "planning", Outcome = RunOutcome.Running };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return (run.Id, taskId);
        });
    }

    private static ItemSpec ForPerson(int pbiId, string kind, string prefix) => Agent(null, pbiId, null, kind, prefix, []) with { Assignee = "human" };

    // A task and the run working for it; with an execution, the task is a step of that flow execution.
    private async Task<(long RunId, string TaskId)> SeedStepRunAsync(int adoId, string? execution, string? status)
    {
        var (_, task) = await SeedAsync(adoId);

        if (execution is not null)
        {
            await SeedExecutionAsync(execution, status!);
            await DbAsync(async db => await db.LocalItems.Where(row => row.Id == task).ExecuteUpdateAsync(set => set.SetProperty(row => row.FlowExecutionId, execution)));
        }

        return (await SeedRunOfAsync(adoId, task), task);
    }

    private Task ForgetAsync(int adoId)
    {
        return DbAsync(async db =>
        {
            await db.AgentRuns.Where(run => run.PbiId == adoId).ExecuteUpdateAsync(set => set.SetProperty(run => run.ItemId, (string?)null));
            await db.LocalItems.Where(row => row.PbiId == adoId).ExecuteDeleteAsync();
            await db.AgentRuns.Where(run => run.PbiId == adoId).ExecuteDeleteAsync();
            await db.FlowExecutions.Where(execution => execution.FlowId == "items-test-flow").ExecuteDeleteAsync();
            await db.Flows.Where(flow => flow.Id == "items-test-flow").ExecuteDeleteAsync();

            return 0;
        });
    }

    private Task<long> SeedRunOfAsync(int adoId, string taskId)
    {
        return DbAsync(async db =>
        {
            var run = new AgentRun { PbiId = adoId, ItemId = taskId, Stage = "refinement", Outcome = RunOutcome.Running };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });
    }

    private Task SeedItemAsync(string id, int adoId, string data, ItemStatus status = ItemStatus.Open, string kind = ItemKinds.Research, string? parent = null)
    {
        return DbAsync(async db =>
        {
            db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = adoId, ParentId = parent, Vault = PowerLoomHost.Vault, Title = "Seeded", Status = status, Assignee = "agent:seeded", Data = data, HeldBy = "[]" });
            await db.SaveChangesAsync();

            return 0;
        });
    }

    private Task SeedExecutionAsync(string id, string status)
    {
        return DbAsync(async db =>
        {
            if (!await db.Flows.AnyAsync(flow => flow.Id == "items-test-flow"))
                db.Flows.Add(new Flow { Id = "items-test-flow", Vault = PowerLoomHost.Vault, Name = "items-test-flow", Version = 1, Definition = "{}", Approval = "ask", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });

            db.FlowExecutions.Add(new FlowExecution { Id = id, FlowId = "items-test-flow", FlowVersion = 1, Definition = "{}", Vault = PowerLoomHost.Vault, TargetKind = "pbi", Status = status, StartedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();

            return 0;
        });
    }

    private Task<int> SeedReposAsync(params string[] names)
    {
        return DbAsync(async db =>
        {
            foreach (var name in names)
                db.Repos.Add(new Repo { Id = name, AdoProject = "p", Name = name, RemoteUrl = "https://x/" + name, Excluded = false, SyncedAt = DateTime.UtcNow, Vault = PowerLoomHost.Vault });

            await db.SaveChangesAsync();

            return names.Length;
        });
    }

    private async Task<LocalItem> LoadAsync(string id) => await DbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id));

#pragma warning disable EF1002 // test queries built from constants
    private async Task<int> CountAsync(string sql) => await DbAsync(db => db.Database.SqlQueryRaw<int>($"select ({sql})::int as \"Value\"").SingleAsync());

    private async Task<string> TextAsync(string sql) => await DbAsync(db => db.Database.SqlQueryRaw<string>($"select ({sql})::text as \"Value\"").SingleAsync());
#pragma warning restore EF1002

    private async Task<T> DbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
