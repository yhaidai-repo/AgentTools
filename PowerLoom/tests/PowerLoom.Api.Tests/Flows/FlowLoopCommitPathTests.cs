using System.Diagnostics;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Flows;

// Loops through the real hand-off commit (PowerLoom Flow, 2026-11-11): the tasks of the rounds are written by the agents' own
// commitCreatedTasks (packages/agents, run by node against this test's PostgreSQL: commitHandOffsCli.ts), not by the test, and
// the engine then settles what it wrote. Same flow as FlowLoopEngineTests: develop → review (required), review → develop
// (optional, another round), review → release (optional, after the loop); three rounds.
[Collection(PowerLoomCollection.Name)]
public sealed class FlowLoopCommitPathTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Builder = "flow-loop-commit-builder";
    private const string Developing = "flow-loop-commit-develop";
    private const string Reviewing = "flow-loop-commit-review";
    private const string Releasing = "flow-loop-commit-release";
    private const int AdoId = 70414;

    private readonly FlowTestAdo _ado = new();

    public async Task InitializeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Builder, label = Builder, enabled = false, handles = new[] { Developing, Reviewing, Releasing }, waitFor = Array.Empty<string>(), limits = new { timeoutMinutes = 1 } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Builder}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        await _ado.EnableAsync(db);

        if (!await db.WorkItems.AnyAsync(row => row.AdoId == AdoId))
            db.WorkItems.Add(new WorkItem { AdoId = AdoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Flow loop commit PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });

        await db.SaveChangesAsync();
    }

    public async Task DisposeAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await FlowTestExecutions.CancelActiveAsync(db);
        await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Builder}");
        await _ado.RestoreAsync(db);
    }

    [Fact]
    public async Task Develop_and_review_run_three_passes_through_the_real_commit_and_the_third_hand_back_is_refused_while_handing_on_still_works()
    {
        var flow = await SaveFlowAsync("Loop real commit");
        var execution = await RunAsync(flow.Id);
        var develop = Assert.Single(await TasksOfAsync(execution.Id));
        var review = develop;

        for (var round = 1; round <= 3; round++)
        {
            await EndTaskAsync(develop.Id, ItemStatus.Done);
            review = await HandOffAsync(develop, Reviewing);

            Assert.Equal((FlowTaskData.KeyOf(execution.Id, "review", round), round), (KeyOf(review), FlowTaskData.RoundOf(review.Data)));

            await EndTaskAsync(review.Id, ItemStatus.Done);

            if (round < 3)
            {
                develop = await HandOffAsync(review, Developing);
                Assert.Equal((FlowTaskData.KeyOf(execution.Id, "develop", round + 1), round + 1), (KeyOf(develop), FlowTaskData.RoundOf(develop.Data)));
            }
        }

        var lastRound = RunConfigOf(review);

        Assert.Equal((Releasing, 3, true), (string.Join(",", lastRound.CreateTasks), lastRound.Round, lastRound.Decider));

        var refused = Assert.Single(await CommitAsync(await CommitOfAsync(review, Developing)));

        Assert.Equal("The loop through \"develop\", \"review\" is at its last round (3 of 3): \"review\" can't hand back to \"develop\". Hand on to the step after the loop, or stop.", refused.Error);
        Assert.DoesNotContain(await TasksOfAsync(execution.Id), task => FlowTaskData.RoundOfKey(KeyOf(task), execution.Id, "develop") == 4);
        Assert.Equal(0, await HandoffsFromAsync(review.Id, Developing));

        var release = await HandOffAsync(review, Releasing);

        await EndTaskAsync(release.Id, ItemStatus.Done);
        await AdvanceAsync(execution.Id);

        var view = await ViewAsync(execution.Id);

        Assert.Equal(("done", 3, "limit-reached"), (view.Status, view.Loops.Single().Round, view.Loops.Single().StopReason));
        Assert.Equal([("develop", "done", (int?)3), ("review", "done", (int?)3), ("release", "done", (int?)null)], view.Steps.Select(step => (step.NodeId, step.Status, step.Round)));
    }

    [Fact]
    public async Task Two_hand_backs_in_the_same_round_at_once_make_one_task_and_the_second_joins_it()
    {
        var flow = await SaveFlowAsync("Loop concurrent");
        var execution = await RunAsync(flow.Id);
        var develop = Assert.Single(await TasksOfAsync(execution.Id));

        await EndTaskAsync(develop.Id, ItemStatus.Done);

        var review = await HandOffAsync(develop, Reviewing);
        var answers = await CommitAsync(await CommitOfAsync(review, Developing), await CommitOfAsync(review, Developing), await CommitOfAsync(review, Developing));
        var next = (await TasksOfAsync(execution.Id)).Where(task => KeyOf(task) == FlowTaskData.KeyOf(execution.Id, "develop", 2)).ToList();

        Assert.All(answers, answer => Assert.Null(answer.Error));
        var only = Assert.Single(next);

        Assert.Equal([only.Id], answers.SelectMany(answer => answer.Ids).Distinct());
        Assert.Equal(3, await HandoffsFromAsync(review.Id, Developing));
        Assert.Equal(2, FlowTaskData.RoundOf(only.Data));
    }

    private sealed record Answer(string[] Ids, string? Error);

    private sealed record Config(string[] CreateTasks, int Round, bool Decider);

    // The agent's hand-off task, as hand_off notes it for `kind`.
    private static object HandOffOf(string kind) => new
    {
        assignee = kind, kind = "task", title = $"Hand off to {kind}", goal = "Continue with the result", doneWhen = "The result is used", outOfScope = (string?)null, effort = "lookup", reason = "The flow needs it",
        evidence = Array.Empty<object>(), blocking = false, dependsOn = Array.Empty<string>(), options = Array.Empty<string>(), steps = Array.Empty<object>(), docPath = (string?)null,
        handoff = new { intent = "continue", gate = "none", package = new { body = "What I did", refs = new { results = Array.Empty<string>(), items = Array.Empty<string>(), notes = Array.Empty<string>() } } },
    };

    // The commit of a hand-off from `sender` as the runner builds it: the sender's markers (execution, node, round) are read from its
    // data, and the run that made it is a run row of the sender's task.
    private async Task<object> CommitOfAsync(LocalItem sender, string kind)
    {
        var flow = new { flowExecutionId = FlowTasks.ExecutionIdOf(sender.Data), flowNodeId = FlowTaskData.NodeIdOf(sender.Data), flowRound = FlowTaskData.RoundOf(sender.Data) };

        return new { context = new { pbiId = AdoId, vault = PowerLoomHost.Vault, parentTaskId = sender.Id, agent = Builder, runId = await RunOfAsync(sender.Id), depth = 0, docsVault = PowerLoomHost.Vault, flow }, task = HandOffOf(kind) };
    }

    private async Task<long> RunOfAsync(string taskId)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = AdoId, ItemId = taskId, Stage = Builder, Outcome = RunOutcome.Success, EndedAt = DateTime.UtcNow };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    private async Task<LocalItem> HandOffAsync(LocalItem sender, string kind)
    {
        var answer = Assert.Single(await CommitAsync(await CommitOfAsync(sender, kind)));

        Assert.Null(answer.Error);

        return await LoadTaskAsync(Assert.Single(answer.Ids));
    }

    // Runs the commits at once in node (tsx) against this test's PostgreSQL and answers each one's ids or error.
    private async Task<List<Answer>> CommitAsync(params object[] commits)
    {
        var request = Path.Combine(Path.GetTempPath(), $"flow-loop-commit-{Guid.NewGuid():N}.json");

        await File.WriteAllTextAsync(request, JsonSerializer.Serialize(new { commits }));

        try
        {
            var (output, error) = await NodeAsync(request);
            var built = JsonSerializer.Deserialize<List<BuiltJson>>(output.Trim().Split('\n').Last(), new JsonSerializerOptions(JsonSerializerDefaults.Web));

            Assert.True(built is not null, $"The commit script answered: {output}{error}");

            return (await Task.WhenAll(built.Zip(commits).Select(pair => SendAsync(pair.First, pair.Second)))).ToList();
        }
        finally
        {
            File.Delete(request);
        }
    }

    private sealed record BuiltJson(JsonElement[]? Outputs, string? Error);

    // The outputs the runner built, sent to PowerLoom's run outputs endpoint, which numbers and places the tasks (the commit at once).
    private async Task<Answer> SendAsync(BuiltJson built, object commit)
    {
        if (built.Error is not null)
            return new Answer([], built.Error);

        var runId = JsonSerializer.SerializeToElement(commit).GetProperty("context").GetProperty("runId").GetInt64();
        var outputs = built.Outputs!.Select(output => new RunOutput(output.GetProperty("kind").GetString()!, output.GetProperty("payload"))).ToList();
        var request = new RunOutputsRequest(runId, $"tasks-{Guid.NewGuid():N}", outputs);
        var response = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/runs/{runId}/outputs");
            scenario.IgnoreStatusCode();
        });
        var body = response.ReadAsText();

        if (response.Context.Response.StatusCode != 200)
            return new Answer([], body);

        var ids = JsonDocument.Parse(body).RootElement.GetProperty("results")[0].GetProperty("ids").EnumerateArray().Where(id => id.ValueKind == JsonValueKind.String).Select(id => id.GetString()!).ToArray();

        return new Answer(ids, null);
    }

    private static async Task<(string Output, string Error)> NodeAsync(string request)
    {
        var packages = Path.Combine(PowerLoomRoot(), "packages", "agents");
        var tsx = Path.Combine(Path.GetDirectoryName(PowerLoomRoot())!, "node_modules", "tsx", "dist", "cli.mjs");
        var start = new ProcessStartInfo("node", [tsx, Path.Combine("src", "taskCreation", "commitHandOffsCli.ts"), request]) { WorkingDirectory = packages, RedirectStandardOutput = true, RedirectStandardError = true };

        start.Environment["DATABASE_URL"] = DatabaseUrl();

        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();

        await process.WaitForExitAsync();

        return (await output, await error);
    }

    private static string DatabaseUrl()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("ConnectionStrings__PowerLoom"));

        return $"postgres://{Uri.EscapeDataString(connection.Username!)}:{Uri.EscapeDataString(connection.Password!)}@{connection.Host}:{connection.Port}/{connection.Database}";
    }

    private static string PowerLoomRoot()
    {
        var folder = new DirectoryInfo(AppContext.BaseDirectory);

        while (folder is not null && !Directory.Exists(Path.Combine(folder.FullName, "packages", "agents")))
            folder = folder.Parent;

        return folder?.FullName ?? throw new InvalidOperationException("The PowerLoom folder (with packages/agents) isn't above the test binaries.");
    }

    private static Config RunConfigOf(LocalItem task)
    {
        var config = JsonDocument.Parse(task.Data!).RootElement.GetProperty("runConfig");
        var loop = config.GetProperty("loop");

        return new Config(config.GetProperty("createTasks").EnumerateArray().Select(kind => kind.GetString()!).ToArray(), loop.GetProperty("round").GetInt32(), loop.GetProperty("decider").GetBoolean());
    }

    private static string? KeyOf(LocalItem task) => JsonDocument.Parse(task.Data!).RootElement.GetProperty("key").GetString();

    private static FlowDefinitionInput DevelopReview()
    {
        return new FlowDefinitionInput(
            [Node("develop", Developing), Node("review", Reviewing), Node("release", Releasing)],
            [new FlowEdgeInput("e1", "develop", "review", "required"), new FlowEdgeInput("e2", "review", "develop", "optional"), new FlowEdgeInput("e3", "review", "release", "optional")]);
    }

    private static FlowNodeInput Node(string id, string kind) => new(id, "agent", Builder, kind, "{kind} for {flow}", 1, new FlowPosition(320, 80));

    private async Task<SavedFlow> SaveFlowAsync(string name)
    {
        return (await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, DevelopReview()), "/api/flows").Receive<SavedFlow>())!;
    }

    private async Task<FlowExecutionView> RunAsync(string flowId)
    {
        return await FlowRunsOnPbi.RunAsync(host, flowId, new RunFlowInput(PowerLoomHost.Vault, new FlowTargetInput("pbi", AdoId, null)));
    }

    private async Task<FlowExecutionView> ViewAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().SingleAsync(execution => execution.Id == executionId);

        return await scope.ServiceProvider.GetRequiredService<FlowExecutions>().ViewAsync(row, CancellationToken.None);
    }

    private async Task AdvanceAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FlowAdvancer>().AdvanceAsync(executionId, CancellationToken.None);
    }

    // What the runner does at the end of a run: the task's status.
    private async Task EndTaskAsync(string taskId, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.Where(item => item.Id == taskId).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    private async Task<List<LocalItem>> TasksOfAsync(string executionId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await FlowExecutionTasks.LoadAllAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), executionId, CancellationToken.None);
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    // How many hand-off rows the task sent to tasks of `kind`.
    private async Task<int> HandoffsFromAsync(string taskId, string kind)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Database
            .SqlQuery<int>($"select count(*)::int as \"Value\" from handoff h join local_item i on i.id = h.to_item_id where h.from_task_id = {taskId} and i.kind = {kind}")
            .SingleAsync();
    }
}
