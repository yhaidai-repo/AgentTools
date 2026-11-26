using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Agents.StopSessionRun.Models;

namespace PowerLoom.Api.Tests.Agents;

// Cancel on an agent session's worker run: the runner is asked to stop that run alone; a run it isn't working on is refused.
[Collection(PowerLoomCollection.Name)]
public sealed class StopSessionRunTests(PowerLoomHost host)
{
    private const long Working = 990101;
    private const long Ended = 990102;

    private FakeRunnerClient Runner => host.Host.Services.GetRequiredService<FakeRunnerClient>();

    [Fact]
    public async Task The_working_session_run_is_stopped_and_one_that_ended_is_refused()
    {
        Runner.RunningSession = Working;

        var stopped = await host.Host.Scenario(scenario => scenario.Post.Url($"/api/runs/{Working}/stop"));
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"/api/runs/{Ended}/stop");
            scenario.StatusCodeShouldBe(HttpStatusCode.Conflict);
        });
        Runner.RunningSession = null;

        Assert.Equal(Working, (await stopped.ReadAsJsonAsync<StoppedSessionRun>())!.RunId);
        Assert.Equal([Working, Ended], Runner.SessionStops);
    }
}
