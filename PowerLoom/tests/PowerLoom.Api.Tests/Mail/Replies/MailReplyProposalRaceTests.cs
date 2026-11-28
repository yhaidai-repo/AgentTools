using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Tasks.CloseItem;
using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Mail.Replies;

// What happens around a Send in progress: the proposal is held from the check to the close, so a mail that left is never followed by a
// close that fails.
[Collection(PowerLoomCollection.Name)]
public sealed class MailReplyProposalRaceTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Draft = "Thanks, we will look at it.";

    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task A_dismissal_asked_for_while_the_reply_is_being_sent_waits_and_finds_the_task_done()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);
        var gate = HoldSends();
        var send = _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, Draft);

        await WaitForSendAsync();

        var dismissal = _setup.CloseAsync(itemId, MailReplyProposalItem.DontSend, HttpStatusCode.Conflict, Draft);

        await AssertStillWaitingAsync(dismissal);
        gate.SetResult();
        await send;

        Assert.Contains("already done", await dismissal);
        Assert.Equal(ItemStatus.Done, (await _setup.ItemAsync(itemId)).Status);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_new_proposal_asked_for_while_the_reply_is_being_sent_waits_and_is_refused()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);
        var gate = HoldSends();
        var send = _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, Draft);

        await WaitForSendAsync();

        var proposal = _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskId, "A better answer.", HttpStatusCode.Conflict);

        await AssertStillWaitingAsync(proposal);
        gate.SetResult();
        await send;

        Assert.Contains("A reply to this mail was already sent.", await proposal);
        Assert.Equal(ItemStatus.Done, (await _setup.ItemAsync(itemId)).Status);
        Assert.Single(await _setup.ProposalsAsync(received.TaskId));
    }

    [Fact]
    public async Task A_proposal_closed_since_the_answer_was_read_sends_nothing()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        var problem = await AnswerStaleAsync(itemId, MailReplyTestSetup.AnswersOf(MailReplyProposalItem.Send, Draft), () => _setup.CloseAsync(itemId, MailReplyProposalItem.DontSend, HttpStatusCode.OK, Draft));

        Assert.Contains("already done", problem.Detail);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Fact]
    public async Task An_answer_the_form_refuses_sends_nothing()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);
        var answers = MailReplyTestSetup.AnswersOf(MailReplyProposalItem.Send, Draft);

        answers["unknown"] = JsonSerializer.SerializeToElement("x");

        var problem = await AnswerStaleAsync(itemId, answers, () => Task.CompletedTask);

        Assert.Contains("is not a field of this form", problem.Detail);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Null((await _setup.StoredMailAsync(received.MailboxId)).ReplyClaimedAt);
    }

    // Answers a proposal as the close endpoint does, with the item read before `meanwhile` happened and without the endpoint's own checks.
    private async Task<Problem> AnswerStaleAsync(string itemId, Dictionary<string, JsonElement> answers, Func<Task> meanwhile)
    {
        using var scope = host.Host.Services.CreateScope();
        var item = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.SingleAsync(row => row.Id == itemId);
        var answer = scope.ServiceProvider.GetServices<IProposalAnswer>().Single(candidate => candidate.IsFor(item));
        var request = new CloseItemRequest(itemId, null, CloseDecision.Done, null, false, answers);

        await meanwhile();

        var closed = await answer.CloseAsync(item, request, () => throw new InvalidOperationException("Nothing to close."), CancellationToken.None);

        return closed.Problem!;
    }

    private TaskCompletionSource HoldSends()
    {
        var gate = new TaskCompletionSource();

        _setup.Servers.SendGate = gate.Task;

        return gate;
    }

    private async Task WaitForSendAsync()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));

        while (_setup.Servers.Sent.Count == 0 && !timeout.IsCancellationRequested)
        {
            await Task.Delay(20);
        }

        Assert.Single(_setup.Servers.Sent);
    }

    private static async Task AssertStillWaitingAsync(Task other)
    {
        var first = await Task.WhenAny(other, Task.Delay(TimeSpan.FromSeconds(1)));

        Assert.NotSame(other, first);
    }
}
