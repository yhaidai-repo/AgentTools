using System.Net;
using Alba;
using PowerLoom.Features.Tasks.AccessRequests;
using PowerLoom.Features.Tasks.AccessRequests.Models;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Tasks;

// A tool refused for access becomes one human task and an anchor on the agent task (single write API, stage 2): one task per
// resource while it is open, a repeated call anchors once.
[Collection(PowerLoomCollection.Name)]
public sealed class AccessRequestTests(PowerLoomHost host)
{
    private const string Form = """{"fields":[{"id":"decision","label":"Access","kind":"select","options":["Done","Cannot be done"],"required":true,"default":null}]}""";

    [Fact]
    public async Task A_refused_tool_makes_one_human_task_per_resource_and_anchors_the_agent_task_once()
    {
        var seed = new StatusEndpointSeed(host, 64131);

        await seed.SeedPbiAsync();

        try
        {
            await AssertOneTaskPerResourceAsync(seed);
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    private async Task AssertOneTaskPerResourceAsync(StatusEndpointSeed seed)
    {
        await seed.AddTaskAsync("001", ItemStatus.InProgress, data: """{"keep":"yes","rerunAfter":["HT-existing"]}""");

        var first = await seed.PostAsync<AccessRequested>("/api/access-requests", Request(seed, "alpha"));
        var again = await seed.PostAsync<AccessRequested>("/api/access-requests", Request(seed, "alpha"));
        var other = await seed.PostAsync<AccessRequested>("/api/access-requests", Request(seed, "bravo"));
        var agentTask = await seed.LoadTaskAsync("001");

        Assert.True(first.Created);
        Assert.Equal((first.Id, false), (again.Id, again.Created));
        Assert.NotEqual(first.Id, other.Id);
        Assert.StartsWith("HT-64131-", first.Id);
        Assert.Contains("\"keep\": \"yes\"", agentTask.Data);
        Assert.Contains($"\"rerunAfter\": [\"HT-existing\", \"{first.Id}\", \"{other.Id}\"]", agentTask.Data);
        Assert.Equal(ItemStatus.InProgress, agentTask.Status);
    }

    [Fact]
    public async Task Requests_for_one_resource_made_at_once_make_one_task()
    {
        var seed = new StatusEndpointSeed(host, 64134);

        await seed.SeedPbiAsync();

        try
        {
            var requests = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => PostDirectAsync(ConcurrentRequest(64134))));

            Assert.Single(requests.Select(request => request.Id).Distinct());
            Assert.Equal(1, requests.Count(request => request.Created));
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    // A request waits for whoever holds the resource's lock, so its check and its insert are not interleaved with another's.
    [Fact]
    public async Task A_request_waits_while_another_request_for_the_same_resource_is_in_progress()
    {
        var seed = new StatusEndpointSeed(host, 64135);

        await seed.SeedPbiAsync();

        try
        {
            await using var held = await HeldAdvisoryLock.TakeAsync(host, AccessRequestWriter.LockKeyOf(PowerLoomHost.Vault, "sql", "locked-resource"));

            var requesting = PostDirectAsync(ConcurrentRequest(64135, "locked-resource"));

            Assert.True(await HeldAdvisoryLock.StaysWaitingAsync(requesting));

            await held.ReleaseAsync();

            Assert.True((await requesting).Created);
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    [Fact]
    public async Task A_task_with_a_malformed_form_is_refused()
    {
        var seed = new StatusEndpointSeed(host, 64132);

        await seed.SeedPbiAsync();

        try
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Post.Json(new { vault = PowerLoomHost.Vault, pbiId = 64132, kind = "sql", resource = "gamma", title = "Access", data = new { form = "not a form" } }).ToUrl("/api/access-requests");
                scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
            });
        }
        finally
        {
            await seed.RemoveAsync();
        }
    }

    [Fact]
    public async Task The_approval_of_a_build_of_an_unpushed_branch_is_written_by_the_endpoint_as_a_human_task()
    {
        var seed = new StatusEndpointSeed(host, 64133);

        await seed.SeedPbiAsync();

        var accessRequest = new { kind = "localStack", resource = "build of unpushed repo-a@0123456789ab", target = "0123456789abcdef" };
        var data = new { form = System.Text.Json.JsonSerializer.Deserialize<object>(Form), accessRequest };
        var created = await seed.PostAsync<AccessRequested>("/api/access-requests", new { vault = PowerLoomHost.Vault, pbiId = 64133, kind = "localStack", resource = accessRequest.resource, title = "Approve building unpushed repo-a@0123456789ab on this PC", body = "approve", data });

        Assert.True(created.Created);
        Assert.StartsWith("HT-64133-", created.Id);
    }

    private async Task<AccessRequested> PostDirectAsync(object body) => (await host.Host.PostJson(body, "/api/access-requests").Receive<AccessRequested>())!;

    private static object ConcurrentRequest(int pbiId, string resource = "shared-resource")
    {
        var accessRequest = new { kind = "sql", resource };
        var data = new { why = "refused", form = System.Text.Json.JsonSerializer.Deserialize<object>(Form), accessRequest };

        return new { vault = PowerLoomHost.Vault, pbiId, kind = "sql", resource, title = $"Access to {resource}", body = "fix it", data };
    }

    private static object Request(StatusEndpointSeed seed, string resource)
    {
        var accessRequest = new { kind = "sql", resource, agentTaskId = seed.Id("001") };
        var data = new { why = "refused", form = System.Text.Json.JsonSerializer.Deserialize<object>(Form), accessRequest };

        return new { vault = PowerLoomHost.Vault, pbiId = 64131, agentTaskId = seed.Id("001"), kind = "sql", resource, title = $"Access to {resource}", body = "fix it", data };
    }
}
