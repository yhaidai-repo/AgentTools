using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Pbis.WorkBranch.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Pbis;

// The work branch: named by the policy and stored at first use (the run outputs endpoint, work-branch kind), set by hand with
// PUT /api/pbis/{adoId}/work-branch (pbi.saveBranch); the branch type it is first named with by PATCH /api/pbis/{adoId} (pbi.update).
[Collection(PowerLoomCollection.Name)]
public sealed class WorkBranchTests(PowerLoomHost host)
{
    private const string Pbi = "Product Backlog Item";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_new_pbi_gets_a_feature_branch_and_a_bug_a_bugfix_branch()
    {
        await SeedAsync(Item(781001, Pbi, "Export orders as CSV"), Item(781002, "Bug", "Crash when saving"));

        Assert.Equal("feature/781001-export-orders-csv", await FirstUseAsync(781001));
        Assert.Equal("bugfix/781002-crash-when-saving", await FirstUseAsync(781002));
        Assert.Equal("feature/781001-export-orders-csv", await StoredAsync(781001));
    }

    [Fact]
    public async Task A_child_item_at_any_depth_gets_the_branch_of_the_top_of_its_parents_and_the_top_stores_it_too()
    {
        await SeedAsync(Item(781010, Pbi, "Archive old orders"), Item(781011, "Bug", "Archive misses refunds", 781010), Item(781012, "Task", "Fix the refund query", 781011));

        Assert.Equal("feature/781010-archive-old-orders", await FirstUseAsync(781012));
        Assert.Equal("feature/781010-archive-old-orders", await StoredAsync(781010));
        Assert.Null(await StoredAsync(781011));
        Assert.Equal("feature/781010-archive-old-orders", await FirstUseAsync(781011));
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

        Assert.All(branches, branch => Assert.Equal("feature/781030-parallel-runs", branch));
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
    public async Task A_child_item_gets_neither_a_branch_nor_a_branch_type_of_its_own_and_is_told_to_change_its_top_pbi()
    {
        await SeedAsync(Item(781070, Pbi, "Parent", branch: "feature/781070-parent"), Item(781071, "Bug", "Child", 781070, "feature/781070-parent"), Item(781072, "Task", "Grandchild", 781071));

        var branch = await RefuseBranchAsync(781072, "feature/781070-elsewhere", HttpStatusCode.BadRequest);
        var type = await RefusePatchAsync(781071, new PbiPatch(BranchType: "bugfix"), HttpStatusCode.BadRequest);

        Assert.Contains("PBI-781070", branch);
        Assert.Contains("PBI-781070", type);
        Assert.Equal("feature/781070-parent", await StoredAsync(781071));
        Assert.Null(await DbAsync(db => db.WorkItems.AsNoTracking().Where(row => row.AdoId == 781071).Select(row => row.BranchType).SingleAsync()));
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
            await WorkBranches.StoreFirstAsync(runDb, 781110, CancellationToken.None);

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
        Assert.Equal("improvement/781050-not-run-yet", await FirstUseAsync(781050));
        Assert.Equal("bugfix", named.BranchType);
        Assert.Empty(again.Changed);
        Assert.Equal("feature/781051-already-named", await StoredAsync(781051));
    }

    [Fact]
    public async Task A_patch_with_an_unknown_value_or_no_field_is_refused_and_an_unknown_pbi_is_not_found()
    {
        await SeedAsync(Item(781090, Pbi, "Patch refusals"));

        await RefusePatchAsync(781090, new PbiPatch(BranchType: "hotfix"), HttpStatusCode.BadRequest);
        await RefusePatchAsync(781090, new PbiPatch(), HttpStatusCode.BadRequest);
        await RefusePatchAsync(789999, new PbiPatch(BranchType: "bugfix"), HttpStatusCode.NotFound);
    }

    private static WorkItem Item(int adoId, string type, string title, int? parentId = null, string? branch = null)
    {
        return new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = type, Title = title, ParentId = parentId, WorkBranch = branch, AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow };
    }

    private async Task<string> FirstUseAsync(int adoId)
    {
        var request = new RunOutputsRequest(null, null, [new RunOutput("work-branch", JsonSerializer.SerializeToElement(new { adoId }, Json))]);
        var response = await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl("/api/runs/0/outputs"));

        return response.ReadAsJson<RunOutputsResult>()!.Results[0].GetProperty("branch").GetString()!;
    }

    private async Task<SavedWorkBranch> SaveBranchAsync(int adoId, string branch)
    {
        var response = await host.Host.Scenario(scenario => scenario.Put.Json(new SaveWorkBranchRequest(branch)).ToUrl($"/api/pbis/{adoId}/work-branch"));

        return response.ReadAsJson<SavedWorkBranch>()!;
    }

    private async Task<string> RefuseBranchAsync(int adoId, string branch, HttpStatusCode status)
    {
        var response = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveWorkBranchRequest(branch)).ToUrl($"/api/pbis/{adoId}/work-branch");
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

    private Task<int> SeedRunningAsync(int adoId)
    {
        return DbAsync(db =>
        {
            db.AgentRuns.Add(new AgentRun { PbiId = adoId, Stage = "implementation", Outcome = RunOutcome.Running });

            return db.SaveChangesAsync();
        });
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
