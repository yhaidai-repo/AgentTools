using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Flows;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Pbis.WorkBranch.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using PowerLoom.Persistence.Reviews;

namespace PowerLoom.Api.Tests.Pbis;

// The work branch: named by the policy and stored at first use (the run outputs endpoint, work-branch kind), set by hand with
// PUT /api/pbis/{adoId}/work-branch (pbi.saveBranch); the branch type it is first named with by PATCH /api/pbis/{adoId} (pbi.update).
[Collection(PowerLoomCollection.Name)]
public sealed class WorkBranchTests(PowerLoomHost host)
{
    private const string Pbi = "Product Backlog Item";

    private readonly FlowTestAdo _ado = new();

    private FakeAdoClientFactory Ado => host.Host.Services.GetRequiredService<FakeAdoClientFactory>();

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_new_pbi_gets_a_feature_branch_and_a_bug_a_bugfix_branch()
    {
        await SeedAsync(Item(781001, Pbi, "Export orders as CSV"), Item(781002, "Bug", "Crash when saving"));

        Assert.Equal("feature/781001-Export-orders-CSV", await FirstUseAsync(781001));
        Assert.Equal("bugfix/781002-Crash-when-saving", await FirstUseAsync(781002));
        Assert.Equal("feature/781001-Export-orders-CSV", await StoredAsync(781001));
    }

    [Fact]
    public async Task A_child_item_at_any_depth_gets_the_branch_of_the_top_of_its_parents_and_the_top_stores_it_too()
    {
        await SeedAsync(Item(781010, Pbi, "Archive old orders"), Item(781011, "Bug", "Archive misses refunds", 781010), Item(781012, "Task", "Fix the refund query", 781011));

        Assert.Equal("feature/781010-Archive-old-orders", await FirstUseAsync(781012));
        Assert.Equal("feature/781010-Archive-old-orders", await StoredAsync(781010));
        Assert.Null(await StoredAsync(781011));
        Assert.Equal("feature/781010-Archive-old-orders", await FirstUseAsync(781011));
    }

    [Fact]
    public async Task A_child_takes_the_branch_its_top_parent_already_has_and_a_stored_branch_never_changes_at_a_later_use()
    {
        await SeedAsync(Item(781020, Pbi, "Ignored title", branch: "powerloom/pbi-781020"), Item(781021, "Bug", "Child", 781020));

        Assert.Equal("powerloom/pbi-781020", await FirstUseAsync(781021));
        Assert.Equal("powerloom/pbi-781020", await FirstUseAsync(781020));

        await DbAsync(db => db.Database.ExecuteSqlAsync($"update work_item set title = 'Renamed', parent_id = null where ado_id in (781020, 781021)"));

        Assert.Equal("powerloom/pbi-781020", await FirstUseAsync(781021));
    }

    [Fact]
    public async Task Two_first_uses_at_the_same_time_leave_one_branch()
    {
        await SeedAsync(Item(781030, Pbi, "Parallel runs"));

        var branches = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => FirstUseAsync(781030)));

        Assert.All(branches, branch => Assert.Equal("feature/781030-Parallel-runs", branch));
    }

    [Fact]
    public async Task Saving_the_branch_changes_it_for_the_pbi_and_the_child_items_that_shared_it_and_the_next_use_answers_it()
    {
        await SeedAsync(Item(781040, Pbi, "Old name", branch: "powerloom/pbi-781040"), Item(781041, "Bug", "Shares it", 781040, "powerloom/pbi-781040"), Item(781042, "Task", "Has its own", 781040, "feature/781042-own"));

        var saved = await SaveBranchAsync(781040, "  improvement/781040-new-name ");

        Assert.Equal(("improvement/781040-new-name", "powerloom/pbi-781040"), (saved.Branch, saved.PreviousBranch));
        Assert.Equal([781041], saved.MovedChildren);
        Assert.Equal("improvement/781040-new-name", await FirstUseAsync(781040));
        Assert.Equal("improvement/781040-new-name", await StoredAsync(781041));
        Assert.Equal("feature/781042-own", await StoredAsync(781042));
    }

    [Fact]
    public async Task A_child_item_saves_a_branch_of_its_own_and_the_items_under_it_on_its_old_branch_move_with_it_while_the_parent_stays()
    {
        await SeedAsync(Item(781070, Pbi, "Parent", branch: "feature/781070-parent"), Item(781071, "Bug", "Child", 781070, "feature/781070-parent"), Item(781072, "Task", "Grandchild", 781071, "feature/781070-parent"), Item(781073, "Task", "Other grandchild", 781071, "feature/781073-own"));

        var saved = await SaveBranchAsync(781071, "bugfix/781071-child-fix");

        Assert.Equal(("bugfix/781071-child-fix", "feature/781070-parent"), (saved.Branch, saved.PreviousBranch));
        Assert.Equal([781072], saved.MovedChildren);
        Assert.Equal("bugfix/781071-child-fix", await StoredAsync(781071));
        Assert.Equal("bugfix/781071-child-fix", await StoredAsync(781072));
        Assert.Equal("feature/781073-own", await StoredAsync(781073));
        Assert.Equal("feature/781070-parent", await StoredAsync(781070));
        Assert.Equal("bugfix/781071-child-fix", await FirstUseAsync(781071));
    }

    [Fact]
    public async Task A_child_item_refuses_a_branch_that_names_a_third_item_and_one_that_breaks_the_policy()
    {
        await SeedAsync(Item(781074, Pbi, "Parent", branch: "feature/781074-parent"), Item(781075, "Bug", "Child", 781074, "feature/781074-parent"));

        var third = await RefuseBranchAsync(781075, "feature/781099-elsewhere", HttpStatusCode.BadRequest);
        var policy = await RefuseBranchAsync(781075, "my-branch", HttpStatusCode.BadRequest);

        Assert.Contains("781075", third);
        Assert.Contains("781074", third);
        Assert.Contains("<type>/<id>-<short-description>", policy);
        Assert.Equal("feature/781074-parent", await StoredAsync(781075));
    }

    [Fact]
    public async Task A_child_item_with_a_branch_of_its_own_rejoins_its_parents_branch_by_naming_the_parents_id()
    {
        await SeedAsync(Item(781076, Pbi, "Parent", branch: "feature/781076-parent"), Item(781077, "Bug", "Child", 781076, "bugfix/781077-own"));

        var saved = await SaveBranchAsync(781077, "feature/781076-parent");

        Assert.Equal("bugfix/781077-own", saved.PreviousBranch);
        Assert.Equal("feature/781076-parent", await StoredAsync(781077));
        Assert.Equal("feature/781076-parent", await StoredAsync(781076));
    }

    [Fact]
    public async Task A_child_item_gets_no_base_and_no_branch_type_of_its_own_and_is_told_to_change_its_top_pbi()
    {
        await SeedAsync(Item(781078, Pbi, "Parent", branch: "feature/781078-parent"), Item(781079, "Bug", "Child", 781078, "feature/781078-parent"));

        var workBase = await RefuseBranchAsync(781079, "bugfix/781079-own", HttpStatusCode.BadRequest, "release/26-7");
        var type = await RefusePatchAsync(781079, new PbiPatch(BranchType: "bugfix"), HttpStatusCode.BadRequest);

        Assert.Contains("PBI-781078", workBase);
        Assert.Contains("PBI-781078", type);
        Assert.Equal("feature/781078-parent", await StoredAsync(781079));
        Assert.Null(await DbAsync(db => db.WorkItems.AsNoTracking().Where(row => row.AdoId == 781079).Select(row => row.BranchType).SingleAsync()));
    }

    [Fact]
    public async Task The_branch_is_not_changed_while_an_implement_or_fix_task_is_open_or_in_progress_on_the_pbi_or_a_child_that_would_move()
    {
        await SeedAsync(Item(781100, Pbi, "Planned", branch: "feature/781100-planned"), Item(781101, Pbi, "Fixing", branch: "feature/781101-fixing"), Item(781102, "Bug", "Shares it", 781101, "feature/781101-fixing"), Item(781103, Pbi, "Built", branch: "feature/781103-built"));
        await SeedTaskAsync("IT-781100-001", ItemKinds.Implement, 781100, ItemStatus.Open);
        await SeedTaskAsync("FX-781102-001", ItemKinds.Fix, 781102, ItemStatus.InProgress);
        await SeedTaskAsync("IT-781103-001", ItemKinds.Implement, 781103, ItemStatus.Done);

        var planned = await RefuseBranchAsync(781100, "feature/781100-renamed", HttpStatusCode.Conflict);
        var fixing = await RefuseBranchAsync(781101, "feature/781101-renamed", HttpStatusCode.Conflict);
        var built = await SaveBranchAsync(781103, "feature/781103-renamed");

        Assert.Contains("IT-781100-001", planned);
        Assert.Contains("FX-781102-001", fixing);
        Assert.Equal("feature/781103-renamed", built.Branch);
        Assert.Equal("feature/781100-planned", await StoredAsync(781100));
    }

    [Fact]
    public async Task A_save_waits_for_a_run_that_is_reading_its_branch_and_then_sees_that_run()
    {
        await SeedAsync(Item(781110, Pbi, "Racing", branch: "feature/781110-racing"));

        using var scope = host.Host.Services.CreateScope();
        var runDb = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await using (var reading = await runDb.Database.BeginTransactionAsync())
        {
            await SeedRunningAsync(781110);
            await WorkBranches.StoreFirstAsync(runDb, 781110, (_, _, _) => Task.FromResult<string?>(null), CancellationToken.None);

            var save = host.Host.Scenario(scenario =>
            {
                scenario.Put.Json(new SaveWorkBranchRequest("feature/781110-renamed")).ToUrl("/api/pbis/781110/work-branch");
                scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
            });

            await Task.Delay(500);

            Assert.False(save.IsCompleted);

            await reading.CommitAsync();
            await save;
        }

        Assert.Equal("feature/781110-racing", await StoredAsync(781110));
    }

    [Fact]
    public async Task The_branch_is_not_changed_while_a_run_works_on_the_pbi_or_on_a_child_item_that_would_move_with_it()
    {
        await SeedAsync(Item(781080, Pbi, "Busy", branch: "feature/781080-busy"), Item(781081, "Bug", "Shares it", 781080, "feature/781080-busy"), Item(781082, Pbi, "Busy too", branch: "feature/781082-busy-too"), Item(781083, "Task", "Own branch", 781082, "feature/781082-own"));
        await SeedRunningAsync(781081);
        await SeedRunningAsync(781083);

        await RefuseBranchAsync(781080, "feature/781080-renamed", HttpStatusCode.Conflict);

        var saved = await SaveBranchAsync(781082, "feature/781082-renamed");

        Assert.Equal("feature/781080-busy", await StoredAsync(781080));
        Assert.Empty(saved.MovedChildren);
    }

    [Fact]
    public async Task A_branch_that_breaks_the_policy_is_refused_and_an_unknown_pbi_is_not_found()
    {
        await SeedAsync(Item(781060, Pbi, "Refusals", branch: "feature/781060-refusals"));

        await RefuseBranchAsync(781060, "feature/781060-has space", HttpStatusCode.BadRequest);
        await RefuseBranchAsync(781060, "feature/781060", HttpStatusCode.BadRequest);
        await RefuseBranchAsync(781060, "Feature/781060-x", HttpStatusCode.BadRequest);
        await RefuseBranchAsync(781060, "hotfix/781060-x", HttpStatusCode.BadRequest);
        await RefuseBranchAsync(781060, "feature/1-other-item", HttpStatusCode.BadRequest);
        await RefuseBranchAsync(789999, "feature/789999-x", HttpStatusCode.NotFound);

        Assert.Equal("feature/781060-refusals", await StoredAsync(781060));
    }

    [Fact]
    public async Task Patching_the_branch_type_stores_it_for_the_first_naming_and_leaves_a_stored_branch()
    {
        await SeedAsync(Item(781050, "Bug", "Not run yet"), Item(781051, Pbi, "Already named", branch: "feature/781051-already-named"));

        var fresh = await PatchAsync(781050, new PbiPatch(BranchType: "improvement"));
        var named = await PatchAsync(781051, new PbiPatch(BranchType: "bugfix"));
        var again = await PatchAsync(781051, new PbiPatch(BranchType: "bugfix"));

        Assert.Equal("improvement", fresh.BranchType);
        Assert.Equal(["branchType"], fresh.Changed);
        Assert.Equal("improvement/781050-Not-run-yet", await FirstUseAsync(781050));
        Assert.Equal("bugfix", named.BranchType);
        Assert.Empty(again.Changed);
        Assert.Equal("feature/781051-already-named", await StoredAsync(781051));
    }

    [Fact]
    public async Task A_normal_pbi_starts_from_the_repo_base_with_nothing_to_ask()
    {
        await SeedAsync(Item(781120, Pbi, "Export invoices", tags: "Backend"));

        var place = await FirstUsePlaceAsync(781120);

        Assert.Equal(("feature/781120-Export-invoices", null, null), (Text(place, "branch"), Text(place, "base"), Text(place, "baseQuestion")));
        Assert.Null(await StoredBaseAsync(781120));
    }

    [Fact]
    public async Task A_hot_fix_with_an_answered_base_starts_from_it_and_stores_it_for_the_pbi_and_its_child_items()
    {
        await SeedAsync(Item(781130, Pbi, "Fix eligibility totals", tags: "hot-fix; Backend"), Item(781131, "Bug", "Totals off", 781130));
        await SeedQuestionAsync("Q-781131-001", 781131, ItemStatus.Answered, """{"answer":{"values":{"baseBranch":" origin/Production/7.267 ","scriptFolder":"7-267-1"},"by":"user"}}""");

        var place = await FirstUsePlaceAsync(781130);

        Assert.Equal(("Production/7.267", null), (Text(place, "base"), Text(place, "baseQuestion")));
        Assert.Equal("Production/7.267", await StoredBaseAsync(781130));
        Assert.Equal("Production/7.267", await StoredBaseAsync(781131));
        Assert.Equal("Production/7.267", Text(await FirstUsePlaceAsync(781131), "base"));
    }

    [Fact]
    public async Task A_child_of_a_hot_fix_without_an_answered_base_gets_a_question_for_a_person_and_no_base()
    {
        await SeedAsync(Item(781140, Pbi, "Fix the export", tags: "Hotfix"), Item(781141, "Bug", "Export drops rows", 781140, tags: "QA"));
        await SeedQuestionAsync("Q-781140-001", 781140, ItemStatus.Answered, """{"answer":{"values":{},"comment":"This should be done from the production branch it is hotfix","by":"user"}}""");
        await SeedQuestionAsync("Q-781140-002", 781140, ItemStatus.Open, """{"form":{"fields":[{"id":"baseBranch","label":"Base","kind":"text","required":true}]}}""");

        var place = await FirstUsePlaceAsync(781141);

        Assert.Null(Text(place, "base"));
        Assert.Contains("PBI-781140 is a hot-fix", Text(place, "baseQuestion"));
        Assert.Contains("DB script folder", Text(place, "baseQuestion"));
        Assert.Null(await StoredBaseAsync(781140));
    }

    [Fact]
    public async Task Only_the_hot_fix_spellings_the_skill_lists_count()
    {
        await SeedAsync(Item(781145, Pbi, "Fix the label", tags: "hot fix; hotfixes"));

        Assert.Null(Text(await FirstUsePlaceAsync(781145), "baseQuestion"));
    }

    [Fact]
    public async Task A_later_answer_replaces_the_base_an_earlier_one_named()
    {
        await SeedAsync(Item(781150, Pbi, "Fix the claim", tags: "hot-fix"));
        await SeedQuestionAsync("Q-781150-001", 781150, ItemStatus.Answered, """{"answer":{"values":{"baseBranch":"release/26-7"},"by":"user"}}""", DateTime.UtcNow.AddHours(-2));

        Assert.Equal("release/26-7", Text(await FirstUsePlaceAsync(781150), "base"));

        await SeedQuestionAsync("Q-781150-002", 781150, ItemStatus.Done, """{"answer":{"values":{"baseBranch":"Production/7.267"},"by":"user"}}""", DateTime.UtcNow.AddHours(-1));

        Assert.Equal("Production/7.267", Text(await FirstUsePlaceAsync(781150), "base"));
        Assert.Equal("Production/7.267", await StoredBaseAsync(781150));
    }

    [Fact]
    public async Task A_person_sets_or_clears_the_base_with_the_branch_and_earlier_answers_no_longer_count()
    {
        await SeedAsync(Item(781155, Pbi, "Fix the totals", branch: "bugfix/781155-Fix-totals", tags: "hot-fix"));
        await SeedQuestionAsync("Q-781155-001", 781155, ItemStatus.Answered, """{"answer":{"values":{"baseBranch":"release/26-7"},"by":"user"}}""", DateTime.UtcNow.AddHours(-1));

        var set = await SaveBranchAsync(781155, "bugfix/781155-Fix-totals", "origin/Production/7.267");

        Assert.Equal("Production/7.267", set.Base);
        Assert.Equal("Production/7.267", Text(await FirstUsePlaceAsync(781155), "base"));

        var cleared = await SaveBranchAsync(781155, "bugfix/781155-Fix-totals", "");

        Assert.Null(cleared.Base);
        Assert.Contains("is a hot-fix", Text(await FirstUsePlaceAsync(781155), "baseQuestion"));
        await RefuseBranchAsync(781155, "bugfix/781155-Fix-totals", HttpStatusCode.BadRequest, "release 26");
    }

    [Fact]
    public async Task A_base_its_azure_devops_repo_lacks_is_refused_when_set_and_asked_again_when_answered()
    {
        await SeedAsync(Item(781190, Pbi, "Fix the invoices", branch: "bugfix/781190-Fix-invoices", tags: "hot-fix"));
        await SeedAdoRepoAsync(781190, "r-781190", "PVS");
        Ado.Client.BranchHeads["r-781190:Production/7.267"] = "abc";
        await DbAsync(async db =>
        {
            await _ado.EnableAsync(db);

            return 0;
        });

        try
        {
            var refused = await RefuseBranchAsync(781190, "bugfix/781190-Fix-invoices", HttpStatusCode.BadRequest, "release/26-7");
            var patched = await PatchAsync(781190, new PbiPatch(Base: "Production/7.267"));

            await SeedQuestionAsync("Q-781190-001", 781190, ItemStatus.Answered, """{"answer":{"values":{"baseBranch":"release/26-9"},"by":"user"}}""");

            var asked = await FirstUsePlaceAsync(781190);

            Assert.Contains("release/26-7 isn't a branch of PVS", refused);
            Assert.Equal("Production/7.267", patched.Base);
            Assert.Equal(["base"], patched.Changed);
            Assert.Contains("release/26-9 isn't a branch of PVS", Text(asked, "baseQuestion"));
            Assert.Equal("Production/7.267", await StoredBaseAsync(781190));
        }
        finally
        {
            await DbAsync(async db =>
            {
                await _ado.RestoreAsync(db);

                return 0;
            });
        }
    }

    [Fact]
    public async Task Pbi_update_sets_and_clears_the_base_without_the_branch_and_not_on_a_child()
    {
        await SeedAsync(Item(781195, Pbi, "Fix the labels", branch: "bugfix/781195-Fix-labels"), Item(781196, "Bug", "Label cut", 781195));

        var set = await PatchAsync(781195, new PbiPatch(Base: "origin/release/26-7"));
        var cleared = await PatchAsync(781195, new PbiPatch(Base: ""));
        var child = await RefusePatchAsync(781196, new PbiPatch(Base: "release/26-7"), HttpStatusCode.BadRequest);

        Assert.Equal("release/26-7", set.Base);
        Assert.Null(cleared.Base);
        Assert.Null(await StoredBaseAsync(781195));
        Assert.Contains("PBI-781195", child);
    }

    [Fact]
    public async Task A_pull_request_branch_in_the_titles_case_can_be_set_as_it_is()
    {
        await SeedAsync(Item(781160, Pbi, "Admin area free trial", branch: "feature/781160-admin-area-free-trial"));

        var saved = await SaveBranchAsync(781160, "feature/781160-Admin-Area-Facility-Free-Trial");

        Assert.Equal("feature/781160-Admin-Area-Facility-Free-Trial", saved.Branch);
        Assert.Equal("feature/781160-Admin-Area-Facility-Free-Trial", await FirstUseAsync(781160));
    }

    [Fact]
    public async Task The_active_pull_requests_of_the_pbi_and_its_child_items_are_answered_with_their_repo_and_source_branch()
    {
        await SeedAsync(Item(781170, Pbi, "Admin area free trial"), Item(781171, "Bug", "Trial ends early", 781170));
        await SeedPullRequestAsync(781171, 6491, "refs/heads/feature/781170-Admin-Area-Facility-Free-Trial");

        var pullRequests = (await FirstUsePlaceAsync(781170)).GetProperty("pullRequests");

        Assert.Equal(1, pullRequests.GetArrayLength());
        Assert.Equal((6491, "PVS", "feature/781170-Admin-Area-Facility-Free-Trial"), (pullRequests[0].GetProperty("id").GetInt32(), Text(pullRequests[0], "repoName"), Text(pullRequests[0], "branch")));
    }

    [Fact]
    public async Task A_closed_pull_request_is_not_answered()
    {
        await SeedAsync(Item(781180, Pbi, "Closed review"));
        await SeedPullRequestAsync(781180, 6492, "refs/heads/feature/781180-Other", isListed: false);

        Assert.Equal(0, (await FirstUsePlaceAsync(781180)).GetProperty("pullRequests").GetArrayLength());
    }

    [Fact]
    public async Task A_patch_with_an_unknown_value_or_no_field_is_refused_and_an_unknown_pbi_is_not_found()
    {
        await SeedAsync(Item(781090, Pbi, "Patch refusals"));

        await RefusePatchAsync(781090, new PbiPatch(BranchType: "hotfix"), HttpStatusCode.BadRequest);
        await RefusePatchAsync(781090, new PbiPatch(), HttpStatusCode.BadRequest);
        await RefusePatchAsync(789999, new PbiPatch(BranchType: "bugfix"), HttpStatusCode.NotFound);
    }

    private static WorkItem Item(int adoId, string type, string title, int? parentId = null, string? branch = null, string? tags = null)
    {
        return new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = type, Title = title, ParentId = parentId, WorkBranch = branch, Tags = tags, AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow };
    }

    private async Task<string> FirstUseAsync(int adoId)
    {
        var place = await FirstUsePlaceAsync(adoId);

        return place.GetProperty("branch").GetString()!;
    }

    private async Task<JsonElement> FirstUsePlaceAsync(int adoId)
    {
        var request = new RunOutputsRequest(null, null, [new RunOutput("work-branch", JsonSerializer.SerializeToElement(new { adoId }, Json))]);
        var response = await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl("/api/runs/0/outputs"));

        return response.ReadAsJson<RunOutputsResult>()!.Results[0];
    }

    private static string? Text(JsonElement place, string property) => place.GetProperty(property).GetString();

    private async Task<SavedWorkBranch> SaveBranchAsync(int adoId, string branch, string? workBase = null)
    {
        var response = await host.Host.Scenario(scenario => scenario.Put.Json(new SaveWorkBranchRequest(branch, workBase)).ToUrl($"/api/pbis/{adoId}/work-branch"));

        return response.ReadAsJson<SavedWorkBranch>()!;
    }

    private async Task<string> RefuseBranchAsync(int adoId, string branch, HttpStatusCode status, string? workBase = null)
    {
        var response = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveWorkBranchRequest(branch, workBase)).ToUrl($"/api/pbis/{adoId}/work-branch");
            scenario.StatusCodeShouldBe(status);
        });

        return await response.ReadAsTextAsync();
    }

    private async Task<UpdatedPbi> PatchAsync(int adoId, PbiPatch patch)
    {
        var response = await host.Host.Scenario(scenario => scenario.Patch.Json(patch).ToUrl($"/api/pbis/{adoId}"));

        return response.ReadAsJson<UpdatedPbi>()!;
    }

    private async Task<string> RefusePatchAsync(int adoId, PbiPatch patch, HttpStatusCode status)
    {
        var response = await host.Host.Scenario(scenario =>
        {
            scenario.Patch.Json(patch).ToUrl($"/api/pbis/{adoId}");
            scenario.StatusCodeShouldBe(status);
        });

        return await response.ReadAsTextAsync();
    }

    private Task<int> SeedTaskAsync(string id, string kind, int adoId, ItemStatus status)
    {
        return DbAsync(db =>
        {
            db.LocalItems.Add(new LocalItem { Id = id, Kind = kind, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = kind, Status = status, Assignee = "agent:implementation", HeldBy = "[]" });

            return db.SaveChangesAsync();
        });
    }

    private Task<int> SeedQuestionAsync(string id, int adoId, ItemStatus status, string data, DateTime? answeredAt = null)
    {
        return DbAsync(db =>
        {
            db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Question, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Which branch?", Status = status, Assignee = "user", HeldBy = "[]", Data = data, ClosedAt = answeredAt ?? DateTime.UtcNow });

            return db.SaveChangesAsync();
        });
    }

    private Task<int> SeedAdoRepoAsync(int adoId, string repoId, string name)
    {
        return DbAsync(db =>
        {
            db.Repos.Add(new Repo { Id = repoId, AdoProject = "Test", Name = name, RemoteUrl = "https://x", Vault = PowerLoomHost.Vault, Kind = RepoKind.Ado });
            db.PbiRepos.Add(new PbiRepo { PbiId = adoId, RepoId = repoId, Source = RepoSource.UserConfirmed });

            return db.SaveChangesAsync();
        });
    }

    private Task<int> SeedPullRequestAsync(int adoId, int prId, string sourceRef, bool isListed = true)
    {
        return DbAsync(db =>
        {
            db.PullRequests.Add(new PullRequest { Id = prId, Vault = PowerLoomHost.Vault, RepoId = "r", RepoName = "PVS", Title = "Free trial", SourceRef = sourceRef, TargetRef = "refs/heads/development", SourceCommit = "c1", WorkItemIds = $"[{adoId}]", Url = "https://x", IsListed = isListed, Iteration = 1, Origin = PullRequestOrigin.Sync, SyncedAt = DateTime.UtcNow });

            return db.SaveChangesAsync();
        });
    }

    private Task<int> SeedRunningAsync(int adoId)
    {
        return DbAsync(db =>
        {
            db.AgentRuns.Add(new AgentRun { PbiId = adoId, Stage = "implementation", Outcome = RunOutcome.Running });

            return db.SaveChangesAsync();
        });
    }

    private Task<string?> StoredBaseAsync(int adoId)
    {
        return DbAsync(db => db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.WorkBaseBranch).SingleAsync());
    }

    private Task<string?> StoredAsync(int adoId)
    {
        return DbAsync(db => db.WorkItems.AsNoTracking().Where(row => row.AdoId == adoId).Select(row => row.WorkBranch).SingleAsync());
    }

    private Task<int> SeedAsync(params WorkItem[] items)
    {
        return DbAsync(db =>
        {
            db.WorkItems.AddRange(items);

            return db.SaveChangesAsync();
        });
    }

    private async Task<T> DbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
