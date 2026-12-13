using Alba;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Agents;

// A provider's usage limit holds only the agents on that provider: their tasks stay open with the reset time as the
// reason (no attempt counted), the agents of other providers dispatch as usual, and the hold ends with the limit.
[Collection(PowerLoomCollection.Name)]
public sealed class ProviderLimitTests(PowerLoomHost host)
{
    private const string OnCodex = "limit-codex";
    private const string OnClaude = "limit-claude";
    private const string ExtraClaudeTask = "limit-claude-extra-task";
    private const string Anthropic = "anthropic";
    private const string OpenAiCodex = "openai-codex";
    private const string CodexModel = """{"runModel":{"model":"gpt-6.1-sol","effort":"medium"}}""";
    private const string ClaudeReason = "Claude subscription limit reached, resets at 2099-01-01 00:00 UTC";
    private const string Reason = "ChatGPT subscription limit reached, resets at 2099-01-01 00:00 UTC";
    private const string LaterReason = "ChatGPT subscription limit reached, resets at 2099-01-02 00:00 UTC";
    private const string OtherHold = "Waiting for you: Q-1-001";

    [Fact]
    public async Task Dispatch_holds_the_tasks_of_a_limited_provider_and_starts_those_of_another()
    {
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        await using var limit = await LimitAsync("2099-01-01T00:00:00Z");

        await DispatchAsync(OnCodex);
        await DispatchAsync(OnClaude);

        var held = await LoadTaskAsync($"{OnCodex}-task");
        var started = await LoadTaskAsync($"{OnClaude}-task");

        Assert.Equal((ItemStatus.Open, $"[\"{Reason}\"]"), (held.Status, held.HeldBy));
        Assert.Equal((ItemStatus.InProgress, "[]"), (started.Status, started.HeldBy));
        Assert.DoesNotContain(runner.Requests, request => request.TaskId == held.Id);
    }

    // The runner runs a task on its own model's provider (data.runModel); dispatch holds it by that provider instead of claiming it
    // for the agent's provider and having the runner hand it back.
    [Fact]
    public async Task Dispatch_holds_a_task_whose_own_model_is_on_a_limited_provider_though_its_agent_is_not()
    {
        var runner = host.Host.Services.GetRequiredService<FakeRunnerClient>();

        await using var limit = await LimitAsync("2099-01-01T00:00:00Z");

        await SetDataAsync($"{OnClaude}-task", """{"runModel":{"model":"gpt-6.1-sol","effort":"medium"}}""");

        var requestsBefore = runner.Requests.Count(request => request.TaskId == $"{OnClaude}-task");

        await DispatchAsync(OnClaude);

        var held = await LoadTaskAsync($"{OnClaude}-task");

        Assert.Equal((ItemStatus.Open, $"[\"{Reason}\"]"), (held.Status, held.HeldBy));
        Assert.Equal(requestsBefore, runner.Requests.Count(request => request.TaskId == held.Id));
    }

    [Fact]
    public async Task Dispatch_adds_the_limit_to_the_other_holds_of_a_task_and_replaces_an_earlier_limit()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z", heldBy: $"[\"{OtherHold}\"]");

        await DispatchAsync(OnCodex);
        await DispatchAsync(OnCodex);

        Assert.Equal($"[\"{OtherHold}\", \"{Reason}\"]", (await LoadTaskAsync($"{OnCodex}-task")).HeldBy);

        await limit.SetAsync("2099-01-02T00:00:00Z", LaterReason);
        await DispatchAsync(OnCodex);

        var held = await LoadTaskAsync($"{OnCodex}-task");

        Assert.Equal($"[\"{OtherHold}\", \"{LaterReason}\"]", held.HeldBy);
        Assert.Equal(ItemStatus.Open, held.Status);
        Assert.Contains(TaskClaims.UsageLimitMarker, LaterReason);
    }

    [Fact]
    public async Task Dispatch_starts_the_held_task_again_once_the_limit_has_ended()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z");

        await DispatchAsync(OnCodex);

        Assert.Equal(ItemStatus.Open, (await LoadTaskAsync($"{OnCodex}-task")).Status);

        await limit.EndAsync();
        await DispatchAsync(OnCodex);

        var task = await LoadTaskAsync($"{OnCodex}-task");

        Assert.Equal((ItemStatus.InProgress, "[]"), (task.Status, task.HeldBy));
    }

    [Fact]
    public async Task Run_now_says_the_reason_for_a_limited_provider_and_accepts_another()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z");

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{OnCodex}/run");
            scenario.StatusCodeShouldBe(409);
        });
        var accepted = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{OnClaude}/run");
            scenario.StatusCodeShouldBe(202);
        });

        Assert.Contains(Reason, await refused.ReadAsTextAsync());
        Assert.NotNull(accepted);
    }

    [Fact]
    public async Task Dispatch_starts_a_codex_model_task_of_a_claude_agent_while_claude_is_limited()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z", provider: Anthropic);

        await SetDataAsync($"{OnClaude}-task", CodexModel);
        await AddClaudeTaskAsync(ExtraClaudeTask);
        await DispatchAsync(OnClaude);

        var codexTask = await LoadTaskAsync($"{OnClaude}-task");
        var claudeTask = await LoadTaskAsync(ExtraClaudeTask);

        Assert.Equal((ItemStatus.InProgress, "[]"), (codexTask.Status, codexTask.HeldBy));
        Assert.Equal((ItemStatus.Open, $"[\"{ClaudeReason}\"]"), (claudeTask.Status, claudeTask.HeldBy));
    }

    [Fact]
    public async Task Run_now_on_a_codex_model_task_is_accepted_while_its_agents_provider_is_limited()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z", provider: Anthropic);

        await SetDataAsync($"{OnClaude}-task", CodexModel);
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{OnClaude}/run");
            scenario.ConfigureHttpContext(context => context.Request.QueryString = new QueryString($"?taskId={OnClaude}-task"));
            scenario.StatusCodeShouldBe(202);
        });
    }

    [Fact]
    public async Task Run_now_on_a_claude_task_is_refused_while_claude_is_limited()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z", provider: Anthropic);

        var refused = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{OnClaude}/run");
            scenario.ConfigureHttpContext(context => context.Request.QueryString = new QueryString($"?taskId={OnClaude}-task"));
            scenario.StatusCodeShouldBe(409);
        });

        Assert.Contains(ClaudeReason, await refused.ReadAsTextAsync());
    }

    [Fact]
    public async Task Run_now_without_a_task_starts_what_can_start_and_names_the_limit()
    {
        await using var limit = await LimitAsync("2099-01-01T00:00:00Z", provider: Anthropic);

        await SetDataAsync($"{OnClaude}-task", CodexModel);
        await AddClaudeTaskAsync(ExtraClaudeTask);

        var accepted = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new { }).ToUrl($"/api/agents/{OnClaude}/run");
            scenario.StatusCodeShouldBe(202);
        });

        Assert.Contains("1 task(s) wait for " + ClaudeReason, await accepted.ReadAsTextAsync());
    }

    [Fact]
    public async Task The_scope_puts_back_the_global_settings_it_found()
    {
        const string found = """{"paused":false,"pausedUntil":null,"dailyBudgetUsd":42}""";

        await SetGlobalAsync(found);

        await using (var limit = await LimitAsync("2099-01-01T00:00:00Z"))
        {
            Assert.Contains("providerLimits", await ReadGlobalAsync() ?? "");
        }

        Assert.Contains("\"dailyBudgetUsd\": 42", await ReadGlobalAsync() ?? "");
        Assert.DoesNotContain("providerLimits", await ReadGlobalAsync() ?? "");

        await SetGlobalAsync(null);
    }

    private Task DispatchAsync(string agentId) => host.Host.InvokeMessageAndWaitAsync(new DispatchAgent(agentId));

    private async Task AddClaudeTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = "Research", Status = ItemStatus.Open, Assignee = $"agent:{OnClaude}", HeldBy = "[]" });

        await db.SaveChangesAsync();
    }

    private async Task<LimitScope> LimitAsync(string until, string heldBy = "[]", string provider = OpenAiCodex)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var found = await ReadGlobalAsync();

        foreach (var (agent, agentProvider) in new[] { (OnCodex, OpenAiCodex), (OnClaude, Anthropic) })
        {
            var definition = $$$"""{"id":"{{{agent}}}","label":"{{{agent}}}","enabled":true,"waitFor":[],"model":{"provider":"{{{agentProvider}}}","model":"m"}}""";

            await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
            await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id = {agent + "-task"}");
            await db.LocalItems.Where(item => item.Id == $"{agent}-task").ExecuteDeleteAsync();
            db.LocalItems.Add(new LocalItem { Id = $"{agent}-task", Kind = ItemKinds.Research, Vault = PowerLoomHost.Vault, Title = "Research", Status = ItemStatus.Open, Assignee = $"agent:{agent}", HeldBy = agent == OnCodex ? heldBy : "[]" });
        }

        await db.SaveChangesAsync();

        var limit = new LimitScope(host, found, this, provider);

        await limit.SetAsync(until);

        return limit;
    }

    private async Task SetDataAsync(string taskId, string data)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Database.ExecuteSqlAsync($"UPDATE local_item SET data = {data}::jsonb WHERE id = {taskId}");
    }

    private async Task<string?> ReadGlobalAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        return (await db.Database.SqlQuery<string>($"SELECT value::text AS \"Value\" FROM agent_config.global WHERE id = 1").ToListAsync()).SingleOrDefault();
    }

    private async Task SetGlobalAsync(string? value)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (value is null)
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.global WHERE id = 1");

            return;
        }

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.global (id, value) VALUES (1, {value}::jsonb) ON CONFLICT (id) DO UPDATE SET value = excluded.value");
    }

    private async Task<LocalItem> LoadTaskAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    // The ChatGPT limit in the global settings, on top of the settings the test host had; the scope puts the host's own
    // settings back (or removes the row it had none), so no other test sees the limit.
    private sealed class LimitScope(PowerLoomHost host, string? found, ProviderLimitTests tests, string provider) : IAsyncDisposable
    {
        public Task EndAsync() => SetAsync("2000-01-01T00:00:00Z");

        public Task SetAsync(string until) => SetAsync(until, provider == Anthropic ? ClaudeReason : Reason);

        public async Task SetAsync(string until, string reason)
        {
            var value = $$$$"""{"paused":false,"pausedUntil":null,"dailyBudgetUsd":10,"providerLimits":{"{{{{provider}}}}":{"until":"{{{{until}}}}","reason":"{{{{reason}}}}"}}}""";

            await tests.SetGlobalAsync(value);
        }

        public async ValueTask DisposeAsync()
        {
            using var scope = host.Host.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

            await tests.SetGlobalAsync(found);
            await db.Database.ExecuteSqlAsync($"DELETE FROM powerloom.agentrunsaga_saga WHERE id IN ({OnCodex + "-task"}, {OnClaude + "-task"}, {ExtraClaudeTask})");
            await db.LocalItems.Where(item => item.Id == $"{OnCodex}-task" || item.Id == $"{OnClaude}-task" || item.Id == ExtraClaudeTask).ExecuteDeleteAsync();
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id IN ({OnCodex}, {OnClaude})");
        }
    }
}
