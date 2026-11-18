using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Agents.ToolCalls;
using PowerLoom.Features.Agents.ToolCalls.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Agents;

[Collection(PowerLoomCollection.Name)]
public sealed class ToolCallsTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "tool-calls-test";
    private const string ItemId = "AT-987-001";
    private const string OtherVault = "tool-calls-other-vault";

    private long runId;

    public async Task InitializeAsync()
    {
        await ClearAsync();

        await ScopedAsync(async db =>
        {
            if (!await db.Vaults.AnyAsync(vault => vault.Name == OtherVault))
                db.Vaults.Add(new Vault { Name = OtherVault, Features = "{}" });

            db.LocalItems.Add(new LocalItem { Id = ItemId, Kind = ItemKinds.Docs, Vault = PowerLoomHost.Vault, Title = "Tool calls test", Status = ItemStatus.Done, Assignee = "agent:research", HeldBy = "[]" });

            var run = new AgentRun { ItemId = ItemId, Stage = Agent, Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();
            runId = run.Id;

            return 0;
        });
    }

    public Task DisposeAsync() => ClearAsync();

    [Fact]
    public async Task A_runs_calls_are_stored_as_names_and_outcomes_with_the_error_cut_to_300_characters()
    {
        var calls = new List<ToolCallEntry>
        {
            new("read_doc", true, 40, "ignored: a call that worked has no error", null),
            new("run_command", false, 1200, new string('x', 900), DateTimeOffset.UtcNow.AddMinutes(-3)),
            new("sandbox_open", false, -5, "  Sandbox is not open  ", null),
        };

        var saved = await PutAsync(calls);
        var rows = await RowsAsync();

        Assert.Equal(3, saved!.Stored);
        Assert.Equal(["read_doc", "run_command", "sandbox_open"], rows.Select(row => row.Tool));
        Assert.Equal([true, false, false], rows.Select(row => row.Ok));
        Assert.Null(rows[0].Error);
        Assert.Equal(300, rows[1].Error!.Length);
        Assert.Equal("Sandbox is not open", rows[2].Error);
        Assert.Equal(0, rows[2].DurationMs);
        Assert.All(rows, row => Assert.Equal((PowerLoomHost.Vault, Agent, runId), (row.Vault, row.AgentId, row.RunId)));
    }

    [Theory]
    [InlineData("curl failed: https://user:hunter2pass@feed.example.com/index.json", "hunter2pass")]
    [InlineData("401 with header Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==", "dXNlcjpwYXNzd29yZDEyMw")]
    [InlineData("bad Bearer abcdefghijklmnopqrstuvwxyz0123456789", "abcdefghijklmnopqrstuvwxyz")]
    [InlineData("env { \"GITHUB_TOKEN\": \"ghp_abcdefghijklmnopqrstuvwxyz0123456789\" }", "ghp_abcdefghij")]
    [InlineData("ANTHROPIC_API_KEY=\"sk-ant-api03-abcdefghijklmnop\" was rejected", "sk-ant-api03")]
    [InlineData("config ADO_PAT: 'abcdefghijklmnop1234'", "abcdefghijklmnop1234")]
    [InlineData("Server=db;User Id=u;Password=Sup3rSecret!x;", "Sup3rSecret")]
    public async Task A_secret_in_an_error_text_is_scrubbed_before_it_is_stored(string error, string secret)
    {
        await PutAsync([new ToolCallEntry("run_command", false, 5, error, null)]);

        var stored = (await RowsAsync()).Single().Error!;

        Assert.DoesNotContain(secret, stored);
        Assert.Contains(SecretScrubber.Marker, stored);
    }

    [Fact]
    public async Task A_secret_that_starts_before_the_cut_does_not_leave_half_of_it()
    {
        var error = new string('e', 280) + " token=\"abcdefghijklmnopqrstuvwxyz0123456789\"";

        await PutAsync([new ToolCallEntry("run_command", false, 5, error, null)]);

        Assert.DoesNotContain("abcdefghij", (await RowsAsync()).Single().Error!);
    }

    [Fact]
    public async Task Sending_a_run_again_replaces_its_calls_instead_of_counting_them_twice()
    {
        await PutAsync([new ToolCallEntry("read_doc", true, 1, null, null), new ToolCallEntry("read_doc", true, 1, null, null)]);
        await PutAsync([new ToolCallEntry("hand_off", false, 2, "refused", null)]);

        var rows = await RowsAsync();

        Assert.Equal(["hand_off"], rows.Select(row => row.Tool));
    }

    [Fact]
    public async Task A_batch_with_a_nameless_tool_or_too_many_calls_is_refused_and_stores_nothing()
    {
        await RefuseAsync(runId, new SaveToolCallsRequest(PowerLoomHost.Vault, Agent, [new ToolCallEntry(" ", true, 1, null, null)]), HttpStatusCode.BadRequest);
        await RefuseAsync(runId, new SaveToolCallsRequest(PowerLoomHost.Vault, Agent, Enumerable.Range(0, 5001).Select(_ => new ToolCallEntry("t", true, 1, null, null)).ToList()), HttpStatusCode.BadRequest);

        Assert.Empty(await RowsAsync());
    }

    [Fact]
    public async Task A_run_that_does_not_exist_or_belongs_to_another_vault_is_refused_and_stores_nothing()
    {
        var calls = new List<ToolCallEntry> { new("t", true, 1, null, null) };

        await RefuseAsync(runId + 100_000, new SaveToolCallsRequest(PowerLoomHost.Vault, Agent, calls), HttpStatusCode.NotFound);
        await RefuseAsync(runId, new SaveToolCallsRequest(OtherVault, Agent, calls), HttpStatusCode.Conflict);
        await RefuseAsync(runId, new SaveToolCallsRequest("no-such-vault", Agent, calls), HttpStatusCode.Conflict);

        Assert.Empty(await RowsAsync());
    }

    [Fact]
    public async Task A_record_of_another_vault_is_not_replaced()
    {
        await ScopedAsync(async db =>
        {
            db.RunToolCalls.Add(new RunToolCall { Vault = OtherVault, AgentId = Agent, RunId = runId, Tool = "kept", Ok = true, CalledAt = DateTime.UtcNow });
            await db.SaveChangesAsync();

            return 0;
        });

        await RefuseAsync(runId, new SaveToolCallsRequest(PowerLoomHost.Vault, Agent, [new ToolCallEntry("t", true, 1, null, null)]), HttpStatusCode.Conflict);

        Assert.Equal(["kept"], (await RowsAsync()).Select(row => row.Tool));
    }

    [Fact]
    public async Task The_failed_calls_have_an_index_of_their_own_for_failures_per_tool()
    {
        var definition = await ScopedAsync(db => db.Database.SqlQuery<string>($"select indexdef as \"Value\" from pg_indexes where indexname = 'run_tool_call_failed_tool_called_idx'").SingleAsync());

        Assert.Contains("(tool, called_at)", definition);
        Assert.Contains("WHERE (NOT ok)", definition);
    }

    private async Task<ToolCallsSaved?> PutAsync(List<ToolCallEntry> calls)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(new SaveToolCallsRequest(PowerLoomHost.Vault, Agent, calls)).ToUrl($"/api/agent-runs/{runId}/tool-calls");
            scenario.StatusCodeShouldBeOk();
        });

        return await result.ReadAsJsonAsync<ToolCallsSaved>();
    }

    private async Task RefuseAsync(long run, SaveToolCallsRequest request, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Put.Json(request).ToUrl($"/api/agent-runs/{run}/tool-calls");
            scenario.StatusCodeShouldBe(status);
        });
    }

    private Task<List<RunToolCall>> RowsAsync() => ScopedAsync(db => db.RunToolCalls.Where(row => row.RunId == runId).OrderBy(row => row.Id).ToListAsync());

    private Task ClearAsync() => ScopedAsync(async db =>
    {
        await db.RunToolCalls.Where(row => row.AgentId == Agent).ExecuteDeleteAsync();
        await db.AgentRuns.Where(run => run.ItemId == ItemId).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => item.Id == ItemId).ExecuteDeleteAsync();

        return 0;
    });

    private async Task<T> ScopedAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
