using System.Net;
using System.Text.Json;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Mail.Replies;

// A proposed reply (POST /api/mail/replies/proposals): the user gets a task to edit and send it, and nothing leaves until a person
// presses Send on it.
[Collection(PowerLoomCollection.Name)]
public sealed class MailReplyProposalTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Draft = "Thanks, we will look at it.";

    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task A_proposal_asks_the_user_and_sends_nothing()
    {
        var received = await _setup.ReceiveAsync();

        var item = await _setup.ItemAsync(await _setup.ProposeAsync(received.TaskId, $"  {Draft}  "));

        using var data = JsonDocument.Parse(item.Data!);
        var fields = data.RootElement.GetProperty("form").GetProperty("fields");

        Assert.Equal((ItemKinds.Human, "human", ItemStatus.Open, PowerLoomHost.Vault), (item.Kind, item.Assignee, item.Status, item.Vault));
        Assert.Equal(((int?)null, (string?)null), (item.PbiId, item.FlowExecutionId));
        Assert.Equal($"Send a reply to \"{MailReplyTestSetup.Subject}\"?", item.Title);
        Assert.Contains(MailReplyTestSetup.Recipient, item.Body);
        Assert.Contains("\"Reports\"", item.Body);
        Assert.Equal(received.TaskId, data.RootElement.GetProperty("mailReplyProposal").GetProperty("taskId").GetString());
        Assert.Equal(("reply", Draft), (fields[0].GetProperty("id").GetString(), fields[0].GetProperty("default").GetString()));
        Assert.Equal(["Send", "Don't send"], fields[1].GetProperty("options").EnumerateArray().Select(option => option.GetString()));
        Assert.Empty(_setup.Servers.Sent);
        Assert.Null(await _setup.ReplyMarkAsync(received.TaskId));
    }

    [Fact]
    public async Task A_person_who_sends_it_mails_the_text_as_they_left_it_and_closes_the_task()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, "Fixed in the next release.");

        var mail = Assert.Single(_setup.Servers.Sent);
        var mark = await _setup.ReplyMarkAsync(received.TaskId);

        Assert.Equal((MailReplyTestSetup.Recipient, "Fixed in the next release."), (mail.To, mail.Text));
        Assert.Equal(received.MessageIdHeader, mail.InReplyTo);
        Assert.Equal("human", mark!.Value.GetProperty("actor").GetString());
        Assert.Equal(ItemStatus.Done, (await _setup.ItemAsync(itemId)).Status);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Send_with_the_reply_box_emptied_sends_nothing_and_leaves_the_proposal_open(string? emptied)
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        var refusal = await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Conflict, emptied);

        Assert.Contains("Write the reply", refusal);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
    }

    [Theory]
    [InlineData(MailReplyProposalItem.DontSend, CloseDecision.Done, Draft, ItemStatus.Done)]
    [InlineData(MailReplyProposalItem.DontSend, CloseDecision.Done, null, ItemStatus.Done)]
    [InlineData(MailReplyProposalItem.DontSend, CloseDecision.Done, "", ItemStatus.Done)]
    [InlineData(MailReplyProposalItem.Send, CloseDecision.Cancel, Draft, ItemStatus.Cancelled)]
    public async Task Any_other_answer_closes_the_task_and_sends_nothing(string button, CloseDecision decision, string? reply, ItemStatus expected)
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        await _setup.CloseAsync(itemId, button, HttpStatusCode.OK, reply, decision: decision);

        Assert.Empty(_setup.Servers.Sent);
        Assert.Equal(expected, (await _setup.ItemAsync(itemId)).Status);
    }

    [Theory]
    [InlineData(null, CloseDecision.Done, false)]
    [InlineData("agent", CloseDecision.Done, false)]
    [InlineData("chat:codex", CloseDecision.Done, false)]
    [InlineData(null, CloseDecision.Cancel, false)]
    [InlineData("agent", CloseDecision.Cancel, false)]
    [InlineData(null, CloseDecision.Done, true)]
    public async Task Only_a_person_closes_a_proposal(string? actor, CloseDecision decision, bool dryRun)
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        var refusal = await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Forbidden, Draft, actor, decision, dryRun);

        Assert.Contains("only a person answers it", refusal);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
    }

    [Fact]
    public async Task A_send_that_fails_leaves_the_proposal_open_with_the_reason()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        _setup.Servers.SendFailure = "The server refused the mail.";

        var refusal = await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Conflict, Draft);

        Assert.Contains("The server refused the mail.", refusal);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
        Assert.Null(await _setup.ReplyMarkAsync(received.TaskId));

        _setup.Servers.SendFailure = null;
        await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, Draft);

        Assert.Equal(ItemStatus.Done, (await _setup.ItemAsync(itemId)).Status);
    }

    [Fact]
    public async Task A_send_to_a_sender_who_is_not_trusted_any_more_leaves_the_proposal_open()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        await _setup.Kit.TrustAsync();

        var refusal = await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Conflict, Draft);

        Assert.Contains("trusted address", refusal);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
    }

    [Fact]
    public async Task A_new_proposal_cancels_the_open_one()
    {
        var received = await _setup.ReceiveAsync();
        var first = await _setup.ProposeAsync(received.TaskId, Draft);

        var second = await _setup.ProposeAsync(received.TaskId, "A better answer.");

        Assert.Equal(ItemStatus.Cancelled, (await _setup.ItemAsync(first)).Status);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(second)).Status);
        Assert.Equal([first, second], (await _setup.ProposalsAsync(received.TaskId)).Select(item => item.Id));
    }

    [Fact]
    public async Task A_proposal_for_a_task_already_answered_sends_nothing_more()
    {
        var received = await _setup.ReceiveAsync();
        var itemId = await _setup.ProposeAsync(received.TaskId, Draft);

        await _setup.SendAsync(received.TaskId, "Sent meanwhile");

        var refusal = await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Conflict, Draft);
        var proposedAgain = await _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskId, Draft, HttpStatusCode.Conflict);

        Assert.Contains("A reply to this mail was already sent.", refusal);
        Assert.Contains("A reply to this mail was already sent.", proposedAgain);
        Assert.Single(_setup.Servers.Sent);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
        Assert.Single(await _setup.ProposalsAsync(received.TaskId));
    }

    [Fact]
    public async Task A_mail_that_cannot_be_answered_gets_no_proposal()
    {
        var received = await _setup.ReceiveAsync(canSend: false);

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskId, Draft, HttpStatusCode.Conflict);

        Assert.Contains("can't send", refusal);
        Assert.Empty(await _setup.ProposalsAsync(received.TaskId));
    }
}
