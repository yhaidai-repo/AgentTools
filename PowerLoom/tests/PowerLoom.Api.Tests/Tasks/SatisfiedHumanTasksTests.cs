using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Pbis.Repos.Models;
using PowerLoom.Features.Pbis.Skills.Models;
using PowerLoom.Features.Pbis.WorkBranch.Models;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// A person's task whose steps ask for PBI settings that are set closes itself, whoever sets them (KI-061, FX-313: a worker handed the
// missing repos to a person, the Coordinator saved them, and the flow went on waiting for the task).
[Collection(PowerLoomCollection.Name)]
public sealed class SatisfiedHumanTasksTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int FlowAdoId = 64801;
    private const int PartialAdoId = 64802;
    private const int MixedAdoId = 64803;
    private const int QuestionAdoId = 64804;
    private const int SettingsAdoId = 64805;
    private const int SameStepAdoId = 64806;
    private const int RunReposAdoId = 64807;

    private static readonly int[] AdoIds = [FlowAdoId, PartialAdoId, MixedAdoId, QuestionAdoId, SettingsAdoId, SameStepAdoId, RunReposAdoId];
    private static readonly string[] RepoIds = ["r-p58-pvs", "r-p58-internal", "r-p58-aa"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task InitializeAsync()
    {
        await DeleteRowsAsync();
        await SeedAsync();
    }

    public Task DisposeAsync() => DeleteRowsAsync();

    [Fact]
    public async Task Saving_the_repos_a_step_asks_for_closes_the_task_as_powerloom_and_leaves_what_waits_on_it_to_go_on()
    {
        await AddTaskAsync($"HT-{FlowAdoId}-001", FlowAdoId, ReposStep(FlowAdoId, ["PVS", "PVS.Internal"]));
        await AddWaitingTaskAsync($"RT-{FlowAdoId}-002", FlowAdoId, $"HT-{FlowAdoId}-001");

        await host.Host.PutJson(new SaveReposRequest(["PVS", "PVS.Internal", "AA-Modernization"]), $"/api/pbis/{FlowAdoId}/repos").Receive<SavedRepos>();

        var task = await ItemAsync($"HT-{FlowAdoId}-001");

        Assert.Equal(ItemStatus.Done, task.Status);
        Assert.Contains($"Done in PowerLoom: already set (PBI-{FlowAdoId} repos include PVS, PVS.Internal)", task.Resolution);
        Assert.Equal("powerloom", await ClosedByAsync(task.Id));
        Assert.Equal(ItemStatus.Open, (await ItemAsync($"RT-{FlowAdoId}-002")).Status);
    }

    [Fact]
    public async Task Saving_less_than_the_step_asks_for_leaves_the_task_open()
    {
        await AddTaskAsync($"HT-{PartialAdoId}-001", PartialAdoId, ReposStep(PartialAdoId, ["PVS", "PVS.Internal"]));

        await host.Host.PutJson(new SaveReposRequest(["PVS"]), $"/api/pbis/{PartialAdoId}/repos").Receive<SavedRepos>();

        Assert.Equal(ItemStatus.Open, (await ItemAsync($"HT-{PartialAdoId}-001")).Status);
    }

    [Fact]
    public async Task A_task_with_a_step_that_is_not_a_pbi_setting_stays_open_for_a_person()
    {
        var option = """{"action":"Raise the option","source":"powerloom","resource":"planning Config","target":{"setting":"agent.option","agentId":"planning","key":"maxDepth","value":4}}""";

        await AddTaskAsync($"HT-{MixedAdoId}-001", MixedAdoId, ReposStep(MixedAdoId, ["PVS"]), option);

        await host.Host.PutJson(new SaveReposRequest(["PVS"]), $"/api/pbis/{MixedAdoId}/repos").Receive<SavedRepos>();

        Assert.Equal(ItemStatus.Open, (await ItemAsync($"HT-{MixedAdoId}-001")).Status);
    }

    [Fact]
    public async Task A_repos_question_confirmed_by_whoever_answers_it_closes_the_task_too()
    {
        await AddTaskAsync($"HT-{QuestionAdoId}-001", QuestionAdoId, ReposStep(QuestionAdoId, ["PVS", "PVS.Internal"]));
        await AddRepoQuestionAsync($"Q-{QuestionAdoId}-002", QuestionAdoId);

        await host.Host.Scenario(scenario => scenario.Post.Json(new CloseRequest(QuestionAdoId, CloseDecision.Answer, "Confirm", false)).ToUrl($"/api/items/Q-{QuestionAdoId}-002/close"));

        var task = await ItemAsync($"HT-{QuestionAdoId}-001");

        Assert.Equal(ItemStatus.Done, task.Status);
        Assert.Equal("powerloom", await ClosedByAsync(task.Id));
    }

    [Fact]
    public async Task A_task_with_a_skills_step_and_a_branch_step_closes_when_the_last_of_them_is_saved()
    {
        var skills = $$$"""{"action":"Add the skill","source":"powerloom","resource":"PBI-{{{SettingsAdoId}}} skills","target":{"setting":"pbi.skills","adoId":{{{SettingsAdoId}}},"add":[{"name":"p58-skill","reason":"Handy"}],"remove":[]}}""";
        var branch = $$$"""{"action":"Set the branch","source":"powerloom","resource":"PBI-{{{SettingsAdoId}}} work branch","target":{"setting":"pbi.branch","adoId":{{{SettingsAdoId}}},"branch":"feature/{{{SettingsAdoId}}}-satisfied","base":null}}""";

        await AddTaskAsync($"HT-{SettingsAdoId}-001", SettingsAdoId, skills, branch);

        await host.Host.PutJson(new SaveSkillsRequest([new SkillChoice("p58-skill", "Handy")]), $"/api/pbis/{SettingsAdoId}/skills").Receive<SavedSkills>();

        var afterSkills = await ItemAsync($"HT-{SettingsAdoId}-001");

        await host.Host.PutJson(new SaveWorkBranchRequest($"feature/{SettingsAdoId}-satisfied", null), $"/api/pbis/{SettingsAdoId}/work-branch").Receive<SavedWorkBranch>();

        var afterBranch = await ItemAsync($"HT-{SettingsAdoId}-001");

        Assert.Equal(ItemStatus.Open, afterSkills.Status);
        Assert.Equal(ItemStatus.Done, afterBranch.Status);
        Assert.Contains($"PBI-{SettingsAdoId} skills include p58-skill", afterBranch.Resolution);
        Assert.Contains($"PBI-{SettingsAdoId} work branch is feature/{SettingsAdoId}-satisfied", afterBranch.Resolution);
    }

    [Fact]
    public async Task A_run_step_that_writes_the_repos_and_then_hands_the_same_repos_to_a_person_closes_that_task()
    {
        var runId = await AddRunAsync(SameStepAdoId);
        var handedOn = new ItemSpec(null, "HT", SameStepAdoId, ItemKinds.Human, null, null, "Add the repos", "open", "human", "Add them", JsonDocument.Parse($"{{\"steps\":[{ReposStep(SameStepAdoId, ["PVS"])}]}}").RootElement, true, true, false, null, null, null, null, null);
        var request = new RunOutputsRequest(runId, "refinement", [DocumentedRepos(SameStepAdoId, "PVS"), new RunOutput("items", Element(new { executionId = (string?)null, items = new[] { handedOn } }))]);

        await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));

        var task = await ItemAsync($"HT-{SameStepAdoId}-001");

        Assert.Equal(ItemStatus.Done, task.Status);
        Assert.Contains($"Done in PowerLoom: already set (PBI-{SameStepAdoId} repos include PVS)", task.Resolution);
        Assert.Equal("powerloom", await ClosedByAsync(task.Id));
    }

    [Fact]
    public async Task A_run_step_that_writes_the_repos_an_open_task_asks_for_closes_it()
    {
        await AddTaskAsync($"HT-{RunReposAdoId}-001", RunReposAdoId, ReposStep(RunReposAdoId, ["PVS", "PVS.Internal"]));

        var runId = await AddRunAsync(RunReposAdoId);
        var request = new RunOutputsRequest(runId, "repos", [DocumentedRepos(RunReposAdoId, "PVS", "PVS.Internal")]);

        await host.Host.Scenario(scenario => scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs"));

        var task = await ItemAsync($"HT-{RunReposAdoId}-001");

        Assert.Equal(ItemStatus.Done, task.Status);
        Assert.Equal("powerloom", await ClosedByAsync(task.Id));
    }

    private static RunOutput DocumentedRepos(int adoId, params string[] names)
    {
        var documented = names.ToDictionary(name => name.ToLowerInvariant(), _ => "pvs");

        return new RunOutput("repo-confirmation", Element(new { pbiId = adoId, names, documented }));
    }

    private static JsonElement Element(object value) => JsonSerializer.SerializeToElement(value, Json);

    private async Task<long> AddRunAsync(int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = adoId, Stage = "better-refinement", Outcome = RunOutcome.Running };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    private static string ReposStep(int adoId, string[] add) =>
        $$$"""{"action":"Enable repository read access","source":"powerloom","resource":"PBI-{{{adoId}}} repos","target":{"setting":"pbi.repos","adoId":{{{adoId}}},"add":{{{JsonSerializer.Serialize(add)}}},"remove":[]}}""";

    private async Task AddTaskAsync(string id, int adoId, params string[] steps)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Human, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Enable repository reads", Status = ItemStatus.Open, Assignee = "human", Data = $$"""{"steps":[{{string.Join(",", steps)}}]}""", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task AddWaitingTaskAsync(string id, int adoId, string waitsFor)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Refinement, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Refine", Status = ItemStatus.Open, Assignee = "agent:refinement", Data = JsonSerializer.Serialize(new { dependsOn = new[] { waitsFor } }, Json), HeldBy = $"[\"Waiting for you: {waitsFor}\"]" });

        await db.SaveChangesAsync();
    }

    private async Task AddRepoQuestionAsync(string id, int adoId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Question, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Confirm repos", Status = ItemStatus.Open, Assignee = "human", Data = """{"key":"repos:PVS,PVS.Internal"}""", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task<LocalItem> ItemAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<string> ClosedByAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityId == id && row.ToStatus == "done").Select(row => row.Actor).SingleAsync();
    }

    private async Task SeedAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        Directory.CreateDirectory(Path.Combine(host.SkillsRoot, "own", "p58-skill"));
        await File.WriteAllTextAsync(Path.Combine(host.SkillsRoot, "own", "p58-skill", "SKILL.md"), "---\ndescription: Handy\n---\n");

        db.Repos.AddRange(new Repo { Id = RepoIds[0], AdoProject = "Proj", Name = "PVS", RemoteUrl = "https://x/pvs", Vault = PowerLoomHost.Vault },
            new Repo { Id = RepoIds[1], AdoProject = "Proj", Name = "PVS.Internal", RemoteUrl = "https://x/internal", Vault = PowerLoomHost.Vault },
            new Repo { Id = RepoIds[2], AdoProject = "Proj", Name = "AA-Modernization", RemoteUrl = "https://x/aa", Vault = PowerLoomHost.Vault });
        db.WorkItems.AddRange(AdoIds.Select(adoId => new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Satisfied human task PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow }));

        await db.SaveChangesAsync();
    }

    private async Task DeleteRowsAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var itemIds = await db.LocalItems.Where(item => item.PbiId != null && AdoIds.Contains(item.PbiId.Value)).Select(item => item.Id).ToListAsync();

        await db.StatusHistories.Where(row => itemIds.Contains(row.EntityId)).ExecuteDeleteAsync();
        await db.PbiRepos.Where(row => AdoIds.Contains(row.PbiId)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.PbiId != null && AdoIds.Contains(item.PbiId.Value)).ExecuteDeleteAsync();
        await db.Database.ExecuteSqlAsync($"delete from agent_commit_step where root_run_id in (select id from agent_run where pbi_id = any({AdoIds}))");
        await db.AgentRuns.Where(run => run.PbiId != null && AdoIds.Contains(run.PbiId.Value)).ExecuteDeleteAsync();
        await db.Repos.Where(repo => RepoIds.Contains(repo.Id)).ExecuteDeleteAsync();
        await db.WorkItems.Where(row => AdoIds.Contains(row.AdoId)).ExecuteDeleteAsync();
    }
}
