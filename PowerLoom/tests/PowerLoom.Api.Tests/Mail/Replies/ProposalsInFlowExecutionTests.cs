using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Flows;
using PowerLoom.MailIntegration.Features.Replies;
using System.Net;

namespace PowerLoom.Api.Tests.Mail.Replies;

// What a flow task's run asks the person through fact_propose and mail_reply (bug of 2026-12-02: both were made outside the flow): the
// question belongs to the run's task and its execution, at the task's node, so the execution shows it and is not done while it waits.
[Collection(PowerLoomCollection.Name)]
public sealed class ProposalsInFlowExecutionTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Draft = "Thanks, we will look at it.";
    private const string NodeId = "start";
    private const string NodeKey = "flowNodeId";

    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task A_run_s_reply_proposal_is_in_its_task_s_execution_and_holds_it_open()
    {
        var (taskId, executionId) = await ReceiveAsync();
        var runId = await _setup.StartRunAsync(taskId, "ask");

        var itemId = await _setup.ProposeAsync(taskId, Draft, runId);

        await AssertInExecutionAsync(itemId, taskId, executionId);
        await AssertHeldUntilClosedAsync(taskId, executionId, () => _setup.CloseAsync(itemId, MailReplyProposalItem.DontSend, HttpStatusCode.OK));
    }

    [Fact]
    public async Task A_run_s_fact_proposal_is_in_its_task_s_execution_and_does_not_hold_it_open()
    {
        var (taskId, executionId) = await ReceiveAsync();
        var runId = await _setup.StartRunAsync(taskId, "ask");

        var itemId = await _setup.ProposeFactAsync($"Reported: totals are wrong {Guid.NewGuid():N}", runId);

        await AssertInExecutionAsync(itemId, taskId, executionId);
        await _setup.EndTaskAsync(taskId);
        await _setup.AdvanceAsync(executionId);

        Assert.Equal(FlowStatuses.Done, await _setup.ExecutionStatusAsync(executionId));
    }

    [Fact]
    public async Task A_proposal_after_the_execution_ended_keeps_only_its_task()
    {
        var (taskId, executionId) = await ReceiveAsync();

        await _setup.EndTaskAsync(taskId);
        await _setup.AdvanceAsync(executionId);

        var runId = await _setup.StartRunAsync(taskId, "ask");
        var item = await _setup.ItemAsync(await _setup.ProposeAsync(taskId, Draft, runId));

        Assert.Equal(FlowStatuses.Done, await _setup.ExecutionStatusAsync(executionId));
        Assert.Equal((taskId, (string?)null), (item.ParentId, item.FlowExecutionId));
        Assert.Null(ItemData.StringOf(item.Data, NodeKey));
    }

    private async Task<(string TaskId, string ExecutionId)> ReceiveAsync()
    {
        var received = await _setup.ReceiveAsync();
        var execution = Assert.Single(await _setup.Kit.ExecutionsAsync(received.FlowIds[0]));

        return (received.TaskId, execution.Id);
    }

    private async Task AssertInExecutionAsync(string itemId, string taskId, string executionId)
    {
        var item = await _setup.ItemAsync(itemId);

        Assert.Equal((taskId, executionId), (item.ParentId, item.FlowExecutionId));
        Assert.Equal(NodeId, ItemData.StringOf(item.Data, NodeKey));
    }

    private async Task AssertHeldUntilClosedAsync(string taskId, string executionId, Func<Task> close)
    {
        await _setup.EndTaskAsync(taskId);
        await _setup.AdvanceAsync(executionId);

        Assert.Equal(FlowStatuses.Running, await _setup.ExecutionStatusAsync(executionId));

        await close();

        Assert.Equal(FlowStatuses.Done, await _setup.ExecutionStatusAsync(executionId));
    }
}
