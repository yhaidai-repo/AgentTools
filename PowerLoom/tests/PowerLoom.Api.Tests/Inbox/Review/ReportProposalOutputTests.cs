using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.MailIntegration.Features.Inbox;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Inbox.Review;

// The Report desk commits its proposal and reply as a run output (single write API), never by writing the table itself.
[Collection(PowerLoomCollection.Name)]
public sealed class ReportProposalOutputTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly ReceiverTestSetup _receiver = new(host);
    private readonly List<long> _runs = [];

    public Task InitializeAsync() => _receiver.StartAsync();

    // The seeded runs point at the reports' tasks: they go first, so the shared reset can delete the tasks.
    public async Task DisposeAsync()
    {
        await _receiver.WithDbAsync(db => db.AgentRuns.Where(run => _runs.Contains(run.Id)).ExecuteDeleteAsync());
        await _receiver.ResetAsync();
    }

    [Fact]
    public async Task The_proposal_and_reply_go_onto_the_received_report_of_the_runs_own_task()
    {
        var id = await _receiver.ReceiveReportAsync();
        var taskId = (await _receiver.RowAsync(id)).TaskId!;

        await CommitAsync(id, taskId);

        var row = await _receiver.RowAsync(id);

        Assert.Equal(ReceivedProblemReport.ProposedStatus, row.Status);
        Assert.Equal("Thank you, it will be recorded.", row.ReplyText);
        Assert.Equal("issue", JsonDocument.Parse(row.Proposal!).RootElement.GetProperty("type").GetString());
    }

    [Fact]
    public async Task Another_task_or_a_report_no_longer_received_changes_nothing()
    {
        var id = await _receiver.ReceiveReportAsync();
        var taskId = (await _receiver.RowAsync(id)).TaskId!;

        await CommitAsync(id, taskId, "PR-999");

        Assert.Equal(ReceivedProblemReport.ReceivedStatus, (await _receiver.RowAsync(id)).Status);

        await _receiver.ProposeAsync(id, """{"type":"none","title":"","text":"","default":[],"options":[]}""", "Earlier reply");
        await CommitAsync(id, taskId);

        Assert.Equal("Earlier reply", (await _receiver.RowAsync(id)).ReplyText);
    }

    // The run belongs to the report's task; the output may name another task, which the report doesn't take.
    private async Task CommitAsync(Guid reportId, string taskId, string? namedTaskId = null)
    {
        var runId = await SeedRunAsync(taskId);
        var payload = new { reportId, taskId = namedTaskId ?? taskId, proposal = new { type = "issue", title = "The board stays empty", text = "The reporter says the board shows no tasks.", @default = Array.Empty<string>(), options = Array.Empty<string>() }, reply = "Thank you, it will be recorded." };
        var output = new RunOutput(ReportProposalOutputHandler.OutputKind, JsonSerializer.SerializeToElement(payload, Json));

        await host.Host.PostJson(new RunOutputsRequest(runId, "report-desk", [output]), $"/api/runs/{runId}/outputs").Receive<JsonElement>();
    }

    private Task<long> SeedRunAsync(string taskId) => _receiver.WithDbAsync(async db =>
    {
        var run = new AgentRun { ItemId = taskId, Stage = ReceiverTestSetup.Agent, Outcome = RunOutcome.Running };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();
        _runs.Add(run.Id);

        return run.Id;
    });
}
