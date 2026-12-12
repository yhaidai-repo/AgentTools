using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.CreateTask;
using PowerLoom.Features.Tasks.CreateTask.Models;
using PowerLoom.Features.Tasks.TaskNotes.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Tasks;

// Tasks the user creates (user decision 2026-10-14): a task type for any agent that takes it, the description as the
// body and the acceptance criteria as `doneWhen`.
[Collection(PowerLoomCollection.Name)]
public sealed class CreateTaskTests(PowerLoomHost host)
{
    private const int AdoId = 64714;
    private const int NotesAdoId = 64771;
    private const int PlanningAdoId = 64719;
    private const int ImplementAdoId = 64723;
    private const int FixNoteAdoId = 64725;
    private const int OnePerPbiAdoId = 648790;
    private const int LockedPbiAdoId = 648791;
    private const int ReviewAdoId = 648792;
    private const string SpacedCheckout = @"D:\pc\repos\Tools Repo\.claude\worktrees\feature x";

    [Fact]
    public async Task Research_without_a_PBI_is_a_goal_for_any_research_agent_on_the_chosen_repos()
    {
        await SeedRepoAsync("r-create", "CreateRepo");

        var refused = await PostAsync(Request("research", repos: ["Nope"]), 400);
        var created = await host.Host.PostJson(Request("research", repos: ["CreateRepo"]), "/api/tasks").Receive<CreatedTask>();
        var task = await LoadAsync(created!.Id);
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Contains("Not among the vault's enabled repositories: Nope.", refused);
        Assert.StartsWith("GT-", task.Id);
        Assert.Equal((ItemKinds.Research, "agent:*", "Find out why", ItemStatus.Open, (int?)null), (task.Kind, task.Assignee, task.Body, task.Status, task.PbiId));
        Assert.Equal(("user", false, false), (data.GetProperty("createdBy").GetString(), data.TryGetProperty("doneWhen", out _), data.TryGetProperty("goal", out _)));
        Assert.Equal(["CreateRepo"], data.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()!));
    }

    [Fact]
    public async Task Refinement_takes_a_PBI_of_the_vault_or_none_and_only_one_waits_per_PBI()
    {
        await SeedPbiAsync();

        var withoutPbi = await host.Host.PostJson(Request("refinement"), "/api/tasks").Receive<CreatedTask>();
        var anotherWithoutPbi = await host.Host.PostJson(Request("refinement"), "/api/tasks").Receive<CreatedTask>();
        var unknownPbi = await PostAsync(Request("refinement", pbi: "999999"), 404);
        var created = await host.Host.PostJson(Request("refinement", pbi: $"#{AdoId}"), "/api/tasks").Receive<CreatedTask>();
        var second = await PostAsync(Request("refinement", pbi: AdoId.ToString()), 409);
        var task = await LoadAsync(created!.Id);
        var taskWithoutPbi = await LoadAsync(withoutPbi!.Id);

        Assert.Matches("^RT-[0-9]+$", withoutPbi.Id);
        Assert.NotEqual(withoutPbi.Id, anotherWithoutPbi!.Id);
        Assert.Equal((ItemKinds.Refinement, "agent:*", (int?)null), (taskWithoutPbi.Kind, taskWithoutPbi.Assignee, taskWithoutPbi.PbiId));
        Assert.Contains("PBI-999999 isn't in test-vault.", unknownPbi);
        Assert.Equal(($"RT-{AdoId}-001", AdoId), (created.Id, created.PbiId));
        Assert.Equal((ItemKinds.Refinement, "agent:*", (int?)AdoId), (task.Kind, task.Assignee, task.PbiId));
        Assert.Contains($"RT-{AdoId}-001 is still open on PBI-{AdoId}.", second);
    }

    [Fact]
    public async Task Tasks_of_a_one_per_PBI_type_made_at_once_make_only_one()
    {
        await SeedPbiAsync(OnePerPbiAdoId);

        var statuses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => PostStatusAsync(Request("refinement", pbi: OnePerPbiAdoId.ToString()))));

        Assert.Equal(1, statuses.Count(status => status == 200));
        Assert.Equal(5, statuses.Count(status => status == 409));
        Assert.Equal(1, await CountOfAsync(ItemKinds.Refinement, OnePerPbiAdoId));
    }

    // A creation waits for whoever holds the PBI's one-per-type lock, so its check and its insert are not interleaved with another's.
    [Fact]
    public async Task A_one_per_PBI_task_waits_while_another_creation_of_that_type_on_the_PBI_is_in_progress()
    {
        await SeedPbiAsync(LockedPbiAdoId);

        await using var held = await HeldAdvisoryLock.TakeAsync(host, TaskCreation.OpenTaskLockKey(LockedPbiAdoId, ItemKinds.Refinement));

        var creating = PostStatusAsync(Request("refinement", pbi: LockedPbiAdoId.ToString()));

        Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(creating));

        await held.ReleaseAsync();

        Assert.Equal(200, await creating);
    }

    [Fact]
    public async Task A_planning_task_takes_a_PBI_or_none_and_is_numbered_per_PBI_or_across_the_app()
    {
        await SeedPbiAsync(PlanningAdoId);

        var withoutPbi = await host.Host.PostJson(Request("planning"), "/api/tasks").Receive<CreatedTask>();
        var created = await host.Host.PostJson(Request("planning", pbi: PlanningAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
        var second = await PostAsync(Request("planning", pbi: PlanningAdoId.ToString()), 409);
        var taskWithoutPbi = await LoadAsync(withoutPbi!.Id);

        Assert.Matches("^DT-[0-9]+$", withoutPbi.Id);
        Assert.Equal((ItemKinds.Planning, "agent:*", (int?)null), (taskWithoutPbi.Kind, taskWithoutPbi.Assignee, taskWithoutPbi.PbiId));
        Assert.Equal(($"DT-{PlanningAdoId}-001", PlanningAdoId), (created!.Id, created.PbiId));
        Assert.Contains($"DT-{PlanningAdoId}-001 is still open on PBI-{PlanningAdoId}.", second);
    }

    // The run config (PowerLoom Flow, I2): what the run may create and whether it waits for approval, on the task's data.
    [Fact]
    public async Task A_task_carries_the_run_config_its_caller_sets_and_none_when_it_sets_none()
    {
        var config = new RunConfig("auto", ["planning", " planning ", "implement"], [" implement ", "implement"]);
        var partial = new RunConfig(MustHandOff: ["planning"]);

        var withConfig = await host.Host.PostJson(Request("planning") with { RunConfig = config }, "/api/tasks").Receive<CreatedTask>();
        var withPartial = await host.Host.PostJson(Request("planning") with { RunConfig = partial }, "/api/tasks").Receive<CreatedTask>();
        var without = await host.Host.PostJson(Request("planning"), "/api/tasks").Receive<CreatedTask>();

        Assert.Equal(("auto", "planning,implement", "implement"), Shaped(RunConfigOf(await LoadAsync(withConfig!.Id))));
        Assert.Equal(((string?)null, (string?)null, "planning"), Shaped(RunConfigOf(await LoadAsync(withPartial!.Id))));
        Assert.Null(RunConfigOf(await LoadAsync(without!.Id)));
    }

    // The model its person chose for the task's runs (data.runModel), beside the run config: a flow's claim rewrites runConfig, not this.
    [Fact]
    public async Task A_task_carries_the_model_and_effort_its_caller_chooses_and_none_when_it_chooses_none()
    {
        var chosen = await host.Host.PostJson(Request("planning") with { Model = " gpt-6.1-sol ", Effort = "low" }, "/api/tasks").Receive<CreatedTask>();
        var modelOnly = await host.Host.PostJson(Request("planning") with { Model = "claude-haiku-5-5" }, "/api/tasks").Receive<CreatedTask>();
        var without = await host.Host.PostJson(Request("planning"), "/api/tasks").Receive<CreatedTask>();

        Assert.Equal(("gpt-6.1-sol", "low"), RunModelOf(await LoadAsync(chosen!.Id)));
        Assert.Equal(("claude-haiku-5-5", (string?)null), RunModelOf(await LoadAsync(modelOnly!.Id)));
        Assert.Null(RunModelOf(await LoadAsync(without!.Id)));
    }

    [Fact]
    public async Task An_effort_without_a_model_and_an_unknown_effort_are_refused_and_create_no_task()
    {
        var withoutModel = await PostAsync(Request("planning") with { Effort = "low" }, 400);
        var unknown = await PostAsync(Request("planning") with { Model = "claude-haiku-5-5", Effort = "huge" }, 400);

        Assert.Contains("An effort belongs to a model: set the model with it.", withoutModel);
        Assert.Contains("Effort \\\"huge\\\" isn't one of: low, medium, high, xhigh, max.", unknown);
    }

    [Fact]
    public void The_model_of_a_task_is_read_back_from_its_data_for_a_copy_and_a_task_without_one_has_none()
    {
        var stored = RunModels.StoredIn("""{"createdBy":"user","runModel":{"model":"gpt-6.1-sol","effort":"low"}}""");

        Assert.Equal("gpt-6.1-sol", stored!.Value.GetProperty("model").GetString());
        Assert.Null(RunModels.StoredIn("""{"createdBy":"user"}"""));
        Assert.Null(RunModels.StoredIn("""{"runModel":"gpt-6.1-sol"}"""));
        Assert.Null(RunModels.StoredIn(null));
    }

    // A copy or a step made for a task carries what the runner can read: a data root that isn't an object, a model without a name and an
    // unknown effort give none, so the flow's advance never fails on them.
    [Fact]
    public void A_model_the_runner_could_not_read_and_a_data_root_that_is_not_an_object_are_not_carried_over()
    {
        Assert.Null(RunModels.StoredIn("null"));
        Assert.Null(RunModels.StoredIn("[1,2]"));
        Assert.Null(RunModels.StoredIn("""{"runModel":{"effort":"low"}}"""));
        Assert.Null(RunModels.StoredIn("""{"runModel":{"model":" "}}"""));
        Assert.Null(RunModels.StoredIn("""{"runModel":{"model":"gpt-6.1-sol","effort":"huge"}}"""));
        Assert.Null(RunModels.StoredIn("""{"runModel":{"model":"gpt-6.1-sol","effort":null}}"""));
        Assert.Equal("low", RunModels.StoredIn("""{"runModel":{"model":"gpt-6.1-sol","effort":"low"}}""")!.Value.GetProperty("effort").GetString());
    }

    // The host's repos folder is D:/pc/repos (Chat__ReposRoot); the path is kept as the person typed it, trimmed.
    [Fact]
    public async Task An_agent_task_carries_the_PC_checkout_its_caller_names_and_none_when_it_names_none()
    {
        var named = await host.Host.PostJson(Request("planning") with { PcCheckout = @" D:\PC\Repos\Tools\.claude\worktrees\feature-x " }, "/api/tasks").Receive<CreatedTask>();
        var blank = await host.Host.PostJson(Request("planning") with { PcCheckout = " " }, "/api/tasks").Receive<CreatedTask>();
        var without = await host.Host.PostJson(Request("planning"), "/api/tasks").Receive<CreatedTask>();

        Assert.Equal(@"D:\PC\Repos\Tools\.claude\worktrees\feature-x", PcCheckoutOf(await LoadAsync(named!.Id)));
        Assert.Null(PcCheckoutOf(await LoadAsync(blank!.Id)));
        Assert.Null(PcCheckoutOf(await LoadAsync(without!.Id)));
    }

    [Fact]
    public async Task A_docs_task_carries_no_PC_checkout()
    {
        var created = await host.Host.PostJson(Request("docs") with { PcCheckout = "D:/pc/repos/Tools" }, "/api/tasks").Receive<CreatedTask>();

        Assert.Null(PcCheckoutOf(await LoadAsync(created!.Id)));
    }

    [Fact]
    public async Task A_PC_checkout_outside_the_repos_folder_is_refused_and_creates_no_task()
    {
        var outside = await PostAsync(Request("planning") with { PcCheckout = @"D:\Other\Tools" }, 400);
        var prefixOnly = await PostAsync(Request("planning") with { PcCheckout = "D:/pc/repos-old/Tools" }, 400);
        var rootItself = await PostAsync(Request("planning") with { PcCheckout = "D:/pc/repos/" }, 400);

        Assert.Contains(@"D:\\Other\\Tools is outside the repos folder D:/pc/repos: PowerLoom reads checkouts only there.", outside);
        Assert.Contains("D:/pc/repos-old/Tools is outside the repos folder", prefixOnly);
        Assert.Contains("D:/pc/repos/ is outside the repos folder", rootItself);
    }

    [Fact]
    public async Task A_relative_PC_checkout_and_one_that_climbs_up_with_two_dots_are_refused()
    {
        var relative = await PostAsync(Request("planning") with { PcCheckout = @"Tools\.claude\worktrees\feature-x" }, 400);
        var noRoot = await PostAsync(Request("planning") with { PcCheckout = "D:pc/repos/Tools" }, 400);
        var climbsUp = await PostAsync(Request("planning") with { PcCheckout = @"D:\pc\repos\Tools\..\..\secrets" }, 400);

        Assert.Contains("isn't a full path without", relative);
        Assert.Contains("isn't a full path without", noRoot);
        Assert.Contains("isn't a full path without", climbsUp);
    }

    [Fact]
    public void A_PC_checkout_is_checked_against_the_repos_folder_only_when_one_is_set()
    {
        Assert.Null(PcCheckouts.ProblemOf("/home/me/repos/Tools", ""));
        Assert.Null(PcCheckouts.ProblemOf(@"d:\PC\REPOS\Tools", @"D:\pc\repos\"));
        Assert.Null(PcCheckouts.ProblemOf(null, "D:/pc/repos"));
        Assert.NotNull(PcCheckouts.ProblemOf("/home/me/repos/Tools", "D:/pc/repos"));
    }

    [Fact]
    public async Task A_run_config_with_an_unknown_value_is_refused_and_creates_no_task()
    {
        var approval = await PostAsync(Request("planning") with { RunConfig = new RunConfig("never") }, 400);
        var unnamedCall = await PostAsync(Request("planning") with { RunConfig = new RunConfig(MustHandOff: ["implement", ""]) }, 400);
        var unnamed = await PostAsync(Request("planning") with { RunConfig = new RunConfig(CreateTasks: [" "]) }, 400);

        Assert.Contains("Run config approval \\\"never\\\" isn't \\\"ask\\\" or \\\"auto\\\".", approval);
        Assert.Contains("Run config mustHandOff names a task type with no name.", unnamedCall);
        Assert.Contains("Run config createTasks names a task type with no name.", unnamed);
    }

    // Implement, review and demonstrate (plan AB, all eight actions): they have no pipeline stage, so they are numbered XT.
    [Fact]
    public async Task An_implement_task_needs_a_PBI_and_a_demonstration_may_have_one()
    {
        await SeedPbiAsync(ImplementAdoId);

        var implementWithoutPbi = await PostAsync(Request("implement"), 400);
        var implement = await host.Host.PostJson(Request("implement", pbi: ImplementAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
        var secondImplement = await host.Host.PostJson(Request("implement", pbi: ImplementAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
        var demonstrationWithoutPbi = await host.Host.PostJson(Request("demonstration"), "/api/tasks").Receive<CreatedTask>();
        var demonstration = await host.Host.PostJson(Request("demonstration", pbi: ImplementAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();

        Assert.Contains("An implement task needs a PBI.", implementWithoutPbi);
        Assert.Equal(($"XT-{ImplementAdoId}-001", $"XT-{ImplementAdoId}-002"), (implement!.Id, secondImplement!.Id));
        Assert.Matches("^XT-[0-9]+$", demonstrationWithoutPbi!.Id);
        Assert.Equal((ItemKinds.Implement, "agent:*", (int?)ImplementAdoId), ((await LoadAsync(implement.Id)).Kind, (await LoadAsync(implement.Id)).Assignee, (await LoadAsync(implement.Id)).PbiId));
        Assert.Equal(ItemKinds.Demonstration, (await LoadAsync(demonstration!.Id)).Kind);
    }

    [Fact]
    public async Task A_review_task_names_the_PBI_whose_work_branch_it_reviews_or_the_PC_checkout_whose_branch_it_reviews()
    {
        await SeedPbiAsync(ReviewAdoId);
        await SeedRepoAsync("r-review", "ReviewRepo");

        var ids = new List<string>();

        try
        {
            var withPbi = await host.Host.PostJson(Request("review", pbi: ReviewAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
            var withCheckout = await host.Host.PostJson(Request("review", repos: ["ReviewRepo"]) with { PcCheckout = SpacedCheckout }, "/api/tasks").Receive<CreatedTask>();
            var withBoth = await host.Host.PostJson(Request("review", pbi: ReviewAdoId.ToString()) with { PcCheckout = SpacedCheckout }, "/api/tasks").Receive<CreatedTask>();

            ids.AddRange([withPbi!.Id, withCheckout!.Id, withBoth!.Id]);

            var pbiTask = await LoadAsync(withPbi.Id);
            var checkoutTask = await LoadAsync(withCheckout.Id);
            var bothTask = await LoadAsync(withBoth.Id);

            Assert.Equal((ItemKinds.Review, (int?)ReviewAdoId, $"XT-{ReviewAdoId}-001"), (pbiTask.Kind, pbiTask.PbiId, pbiTask.Id));
            Assert.Equal((ItemKinds.Review, (int?)null, SpacedCheckout, "ReviewRepo"), (checkoutTask.Kind, checkoutTask.PbiId, PcCheckoutOf(checkoutTask), ReposOf(checkoutTask).Single()));
            Assert.Equal(((int?)ReviewAdoId, SpacedCheckout), (bothTask.PbiId, PcCheckoutOf(bothTask)));
        }
        finally
        {
            await DeleteWorkAsync(ids, ReviewAdoId, "r-review");
        }
    }

    [Fact]
    public async Task A_review_task_with_neither_a_PBI_nor_a_PC_checkout_and_a_checkout_without_a_repo_are_refused_and_create_no_task()
    {
        var neither = await PostAsync(Request("review"), 400);
        var noRepo = await PostAsync(Request("review") with { PcCheckout = SpacedCheckout }, 400);
        var oneOfEach = await PostAsync(Request("review", repos: ["Nope"]) with { PcCheckout = SpacedCheckout }, 400);

        Assert.Contains("A review task reviews a PBI's work branch or a PC checkout: give pbi or pcCheckout.", neither);
        Assert.Contains("A review of a PC checkout without a PBI needs the repo it belongs to: give repos.", noRepo);
        Assert.Contains("Not among the vault's enabled repositories: Nope.", oneOfEach);
    }

    // The fix task of a review lists every open comment with its answer: an implementation task may carry a long note.
    [Fact]
    public async Task An_implement_task_takes_a_long_note_and_other_types_stop_at_the_usual_limit()
    {
        await SeedPbiAsync(FixNoteAdoId);

        var longNote = new string('x', 15_000);
        var tooLong = new string('x', TaskCreation.ImplementTextMax + 1);
        var research = await PostAsync(new CreateTaskRequest(PowerLoomHost.Vault, "research", "Why it fails", longNote, null, [], null), 400);
        var refused = await PostAsync(new CreateTaskRequest(PowerLoomHost.Vault, "implement", "Fix the comments", tooLong, FixNoteAdoId.ToString(), null, null), 400);
        var created = await host.Host.PostJson(new CreateTaskRequest(PowerLoomHost.Vault, "implement", "Fix the comments", longNote, FixNoteAdoId.ToString(), null, null), "/api/tasks").Receive<CreatedTask>();

        Assert.Contains("Description: 1 to 4000 characters required.", research);
        Assert.Contains("Description: 1 to 20000 characters required.", refused);
        Assert.Equal(longNote, (await LoadAsync(created!.Id)).Body);
    }

    [Fact]
    public async Task A_docs_task_names_no_note_and_takes_no_PBI()
    {
        var withPbi = await PostAsync(Request("docs", pbi: AdoId.ToString()), 400);
        var created = await host.Host.PostJson(Request("docs"), "/api/tasks").Receive<CreatedTask>();
        var task = await LoadAsync(created!.Id);
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Contains("A docs task takes no PBI.", withPbi);
        Assert.StartsWith("WT-", task.Id);
        Assert.Equal((ItemKinds.Docs, "agent:*", "Find out why"), (task.Kind, task.Assignee, task.Body));
        Assert.Equal(("request", PowerLoomHost.Vault, false), (data.GetProperty("mode").GetString(), data.GetProperty("vault").GetString(), data.TryGetProperty("doneWhen", out _)));
        Assert.False(data.TryGetProperty("path", out _));
    }

    // A test task (Autotest, design 2026-10-20) has no pipeline stage: numbered per PBI as TT, or across the app without one.
    [Fact]
    public async Task A_test_task_takes_a_PBI_or_none_and_is_numbered_per_PBI_or_across_the_app()
    {
        var withoutPbi = await host.Host.PostJson(Request("test"), "/api/tasks").Receive<CreatedTask>();
        var created = await host.Host.PostJson(Request("test", pbi: AdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
        var task = await LoadAsync(created!.Id);
        var taskWithoutPbi = await LoadAsync(withoutPbi!.Id);

        Assert.Matches("^TT-[0-9]+$", withoutPbi.Id);
        Assert.Equal((ItemKinds.Test, "agent:*", (int?)null), (taskWithoutPbi.Kind, taskWithoutPbi.Assignee, taskWithoutPbi.PbiId));
        Assert.Equal($"TT-{AdoId}-001", task.Id);
        Assert.Equal((ItemKinds.Test, "agent:*", AdoId), (task.Kind, task.Assignee, task.PbiId));
    }

    // A test task's own notes (user decision 2026-10-21): kept in its data, refused when they changed meanwhile.
    [Fact]
    public async Task A_test_task_keeps_the_users_notes_and_refuses_a_stale_save()
    {
        await SeedPbiAsync(NotesAdoId);

        var created = await host.Host.PostJson(Request("test", pbi: NotesAdoId.ToString()), "/api/tasks").Receive<CreatedTask>();
        var path = $"/api/items/{created!.Id}/user-notes";

        var saved = await host.Host.PutJson(new SaveTaskNotesRequest(" Use request 1190908. ", ""), path).Receive<TaskUserNotes>();
        var stale = await PutAsync(path, new SaveTaskNotesRequest("Something else", ""), 409);
        var task = await LoadAsync(created.Id);
        var data = JsonDocument.Parse(task.Data!).RootElement;

        Assert.Equal("Use request 1190908.", saved!.Text);
        Assert.Contains("The notes changed since this page loaded", stale);
        Assert.Equal("Use request 1190908.", data.GetProperty("userNotes").GetString());
        Assert.False(data.TryGetProperty("doneWhen", out _));
    }

    // The vault review is a task type (user decision 2026-10-18): it reviews the task's vault.
    [Fact]
    public async Task A_vault_review_task_reviews_its_vault_and_takes_no_PBI()
    {
        var withPbi = await PostAsync(Request("vault-review", pbi: AdoId.ToString()), 400);
        var created = await host.Host.PostJson(Request("vault-review"), "/api/tasks").Receive<CreatedTask>();
        var task = await LoadAsync(created!.Id);

        Assert.Contains("A vault-review task takes no PBI.", withPbi);
        Assert.StartsWith("VR-", task.Id);
        Assert.Equal((ItemKinds.VaultReview, "agent:*", PowerLoomHost.Vault, (int?)null), (task.Kind, task.Assignee, task.Vault, task.PbiId));
    }

    [Fact]
    public async Task A_fix_task_is_not_made_from_the_task_form()
    {
        var refused = await PostAsync(Request("fix"), 400);

        Assert.Contains("A fix task is made from a review's open comments (review_createFixTask), not from the task form or a schedule.", refused);
    }

    [Fact]
    public async Task An_unknown_type_is_refused()
    {
        var unknownType = await PostAsync(Request("deploy"), 400);

        Assert.Contains("Unknown task type deploy; one of: refinement, research, planning, implement, test, review, demonstration, docs, vault-review.", unknownType);
    }

    private static RunConfig? RunConfigOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.TryGetProperty("runConfig", out var config) ? config.Deserialize<RunConfig>(new JsonSerializerOptions(JsonSerializerDefaults.Web)) : null;
    }

    private static (string?, string?)? RunModelOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.TryGetProperty("runModel", out var model) ? (model.GetProperty("model").GetString(), model.TryGetProperty("effort", out var effort) ? effort.GetString() : null) : null;
    }

    private static List<string> ReposOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.GetProperty("repos").EnumerateArray().Select(repo => repo.GetString()!).ToList();
    }

    private static string? PcCheckoutOf(LocalItem task)
    {
        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.TryGetProperty("pcCheckout", out var checkout) ? checkout.GetString() : null;
    }

    private static (string?, string?, string?) Shaped(RunConfig? config) => (config?.Approval, config?.CreateTasks is null ? null : string.Join(",", config.CreateTasks), config?.MustHandOff is null ? null : string.Join(",", config.MustHandOff));

    private static CreateTaskRequest Request(string type, string? pbi = null, List<string>? repos = null)
    {
        return new CreateTaskRequest(PowerLoomHost.Vault, type, "Why it fails", "Find out why", pbi, repos, null);
    }

    private async Task<string> PutAsync(string path, SaveTaskNotesRequest request, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl(path);
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    private async Task<string> PostAsync(CreateTaskRequest request, int status)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl("/api/tasks");
            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    private async Task<int> PostStatusAsync(CreateTaskRequest request)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl("/api/tasks");
            scenario.IgnoreStatusCode();
        });

        return result.Context.Response.StatusCode;
    }

    private async Task<int> CountOfAsync(string kind, int pbiId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.CountAsync(item => item.Kind == kind && item.PbiId == pbiId);
    }

    private async Task DeleteWorkAsync(List<string> taskIds, int adoId, string repoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => taskIds.Contains(item.Id) || item.PbiId == adoId).ExecuteDeleteAsync();
        await db.WorkItems.Where(item => item.AdoId == adoId).ExecuteDeleteAsync();
        await db.Repos.Where(repo => repo.Id == repoId).ExecuteDeleteAsync();
    }

    private async Task SeedRepoAsync(string id, string name)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Repos.Add(new Repo { Id = id, AdoProject = "Proj", Name = name, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault });
        await db.SaveChangesAsync();
    }

    private async Task SeedPbiAsync(int adoId = AdoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Create task PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }
}
