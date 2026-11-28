using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Features.Flows.Models;
using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Mail.Replies;

// The reply to a mail task's sender (POST /api/mail/replies): one mail, from the receiving mailbox, to a trusted address only.
[Collection(PowerLoomCollection.Name)]
public sealed class MailReplySendTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task A_flows_mail_task_names_its_mail()
    {
        var received = await _setup.ReceiveAsync();

        var task = await _setup.ItemAsync(received.TaskId);

        using var data = JsonDocument.Parse(task.Data!);
        var mail = data.RootElement.GetProperty("mail");

        Assert.Equal((received.MailboxId, received.MessageId), (mail.GetProperty("mailboxId").GetString(), mail.GetProperty("messageId").GetString()));
    }

    [Fact]
    public async Task A_reply_goes_once_from_the_receiving_mailbox_to_the_sender_under_the_mails_thread()
    {
        var received = await _setup.ReceiveAsync();

        var sent = await _setup.SendAsync(received.TaskId, "  Thanks, we are on it.  ");

        var mail = Assert.Single(_setup.Servers.Sent);
        var mark = await _setup.ReplyMarkAsync(received.TaskId);

        Assert.True(sent.Ok, sent.Detail);
        Assert.Equal((MailReplyTestSetup.Recipient, $"Re: {MailReplyTestSetup.Subject}", "Thanks, we are on it."), (mail.To, mail.Subject, mail.Text));
        Assert.Equal(received.MessageIdHeader, mail.InReplyTo);
        Assert.Equal("auto-replied", mail.Headers["Auto-Submitted"]);
        Assert.Equal(received.MailboxId, Assert.Single(_setup.Servers.SentFrom).Id);
        Assert.Equal(MailReplyTestSetup.ChatActor, mark!.Value.GetProperty("actor").GetString());
        Assert.True(mark.Value.TryGetProperty("sentAt", out _));

        var stored = await _setup.StoredMailAsync(received.MailboxId);

        Assert.True(stored is { ReplyClaimedAt: not null, ReplySentAt: not null });
    }

    [Theory]
    [InlineData("Re: Wrong total")]
    [InlineData("RE: Wrong total")]
    public async Task A_subject_that_is_a_reply_already_gets_no_second_prefix(string subject)
    {
        var received = await _setup.ReceiveAsync(subject: subject);

        await _setup.SendAsync(received.TaskId, "Thanks");

        Assert.Equal(subject, Assert.Single(_setup.Servers.Sent).Subject);
    }

    [Fact]
    public async Task Two_tasks_of_one_mail_get_one_reply_between_them()
    {
        var received = await _setup.ReceiveAsync(flows: 2);

        await _setup.SendAsync(received.TaskIds[0], "First");

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskIds[1], "Second", HttpStatusCode.Conflict);
        var proposal = await _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskIds[1], "Second", HttpStatusCode.Conflict);

        Assert.Equal(2, received.TaskIds.Distinct().Count());
        Assert.Contains("A reply to this mail was already sent.", refusal);
        Assert.Contains("A reply to this mail was already sent.", proposal);
        Assert.Single(_setup.Servers.Sent);
        Assert.Empty(await _setup.ProposalsAsync(received.TaskIds[1]));
    }

    [Fact]
    public async Task A_second_reply_to_the_same_task_is_refused()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.SendAsync(received.TaskId, "First");

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Second", HttpStatusCode.Conflict);

        Assert.Contains("A reply to this mail was already sent.", refusal);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_reply_asked_for_while_one_is_being_sent_is_refused()
    {
        var received = await _setup.ReceiveAsync();
        var gate = new TaskCompletionSource();

        _setup.Servers.SendGate = gate.Task;

        var first = _setup.SendAsync(received.TaskId, "First");

        await WaitForSendAsync();

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Second", HttpStatusCode.Conflict);

        gate.SetResult();

        Assert.True((await first).Ok);
        Assert.Contains("didn't finish and may have gone out", refusal);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_send_that_may_have_gone_out_keeps_the_mail_claimed()
    {
        var received = await _setup.ReceiveAsync();

        _setup.Servers.SendFailure = "The server hung up.";
        _setup.Servers.FailureMayHaveBeenSent = true;

        var failed = await _setup.SendAsync(received.TaskId, "Thanks");

        _setup.Servers.SendFailure = null;

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);
        var stored = await _setup.StoredMailAsync(received.MailboxId);

        Assert.Equal((false, "The send didn't finish and may have gone out: The server hung up."), (failed.Ok, failed.Detail));
        Assert.Contains($"A send started at {stored.ReplyClaimedAt:u} didn't finish and may have gone out.", System.Text.RegularExpressions.Regex.Unescape(refusal));
        Assert.Null(stored.ReplySentAt);
        Assert.Null(await _setup.ReplyMarkAsync(received.TaskId));
        Assert.Single(_setup.Servers.Sent);
    }

    [Theory]
    [InlineData("Auto-Submitted", "auto-generated")]
    [InlineData("Auto-Submitted", "auto-replied; owner-email=someone@vendor.test")]
    [InlineData("auto-submitted", "AUTO-NOTIFIED")]
    [InlineData("Precedence", "bulk")]
    [InlineData("Precedence", "Junk")]
    [InlineData("Precedence", "list")]
    [InlineData("precedence", "auto_reply")]
    public async Task A_mail_sent_automatically_gets_no_reply_and_no_proposal(string header, string value)
    {
        var received = await _setup.ReceiveAsync();

        await _setup.RewriteMailAsync(received.MailboxId, message => message.Headers.Add(header, value));

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);

        await _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);

        Assert.Contains("sent automatically", refusal);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Empty(await _setup.ProposalsAsync(received.TaskId));
    }

    [Theory]
    [InlineData("Auto-Submitted", "no")]
    [InlineData("Precedence", "first-class")]
    public async Task A_mail_that_says_a_person_sent_it_is_answered(string header, string value)
    {
        var received = await _setup.ReceiveAsync();

        await _setup.RewriteMailAsync(received.MailboxId, message => message.Headers.Add(header, value));

        Assert.True((await _setup.SendAsync(received.TaskId, "Thanks")).Ok);
    }

    [Fact]
    public async Task A_mail_from_the_mailboxs_own_address_gets_no_reply()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.Kit.ChangeMailboxAsync(received.MailboxId, mailbox => mailbox.Account = MailReplyTestSetup.Sender.ToUpperInvariant());

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);

        Assert.Contains("own address", refusal);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Theory]
    [InlineData(null, "X-PowerLoom-Actor")]
    [InlineData("agent:report-desk", "only from a run")]
    [InlineData("Agent:report-desk", "only from a run")]
    public async Task A_send_without_a_named_caller_or_from_an_agent_without_its_run_is_refused(string? actor, string reason)
    {
        var received = await _setup.ReceiveAsync();

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Forbidden, actor);

        Assert.Contains(reason, refusal);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Theory]
    [InlineData("agent:report-desk")]
    [InlineData(MailReplyTestSetup.ChatActor)]
    public async Task A_run_whose_approval_is_ask_cannot_send_whoever_it_says_it_is(string actor)
    {
        var received = await _setup.ReceiveAsync();
        var runId = await _setup.StartRunAsync(received.TaskId, "ask");

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Forbidden, actor, runId);

        Assert.Contains("approval is auto", refusal);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_run_nobody_knows_cannot_send()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Forbidden, "agent:report-desk", 987_654_321);

        Assert.Empty(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_run_whose_approval_is_auto_sends()
    {
        var received = await _setup.ReceiveAsync();
        var runId = await _setup.StartRunAsync(received.TaskId, "auto");

        var sent = await _setup.SendAsync(received.TaskId, "Thanks", "agent:report-desk", runId);

        Assert.True(sent.Ok, sent.Detail);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_proposal_names_who_asks()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.RefusedAsync(MailReplyTestSetup.ProposalsPath, received.TaskId, "Thanks", HttpStatusCode.Forbidden, actor: null);

        Assert.Empty(await _setup.ProposalsAsync(received.TaskId));
    }

    [Fact]
    public async Task A_started_over_copy_keeps_the_mail_and_gets_no_second_reply()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.SendAsync(received.TaskId, "Thanks");

        var original = Assert.Single(await _setup.Kit.ExecutionsAsync(received.FlowIds[0]));

        await host.Host.Scenario(scenario => scenario.Post.Json(new StartOverFlowInput(PowerLoomHost.Vault, CancelRunning: true)).ToUrl($"/api/flow-executions/{original.Id}/start-over"));

        var copy = (await _setup.Kit.ExecutionsAsync(received.FlowIds[0])).Single(execution => execution.Id != original.Id).ItemId!;
        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, copy, "Thanks again", HttpStatusCode.Conflict);

        Assert.NotEqual(received.TaskId, copy);
        Assert.Contains("A reply to this mail was already sent.", refusal);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_sender_who_is_not_trusted_gets_nothing_and_the_task_stays_unanswered()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.Kit.TrustAsync("someone-else@vendor.test");

        var sent = await _setup.SendAsync(received.TaskId, "Thanks");

        Assert.False(sent.Ok);
        Assert.Contains($"{MailReplyTestSetup.Recipient} isn't a trusted address", sent.Detail);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Null(await _setup.ReplyMarkAsync(received.TaskId));
    }

    [Fact]
    public async Task A_mail_that_did_not_go_out_can_be_sent_again()
    {
        var received = await _setup.ReceiveAsync();

        _setup.Servers.SendFailure = "The server refused the mail.";

        var failed = await _setup.SendAsync(received.TaskId, "Thanks");

        _setup.Servers.SendFailure = null;

        var retried = await _setup.SendAsync(received.TaskId, "Thanks");

        Assert.Equal((false, "The server refused the mail."), (failed.Ok, failed.Detail));
        Assert.True(retried.Ok);
        Assert.Equal(2, _setup.Servers.Sent.Count);
    }

    [Fact]
    public async Task A_mailbox_that_cannot_send_is_refused_and_no_other_mailbox_sends_for_it()
    {
        var received = await _setup.ReceiveAsync(canSend: false);
        var (other, _) = await _setup.Kit.ConnectAsync(PowerLoom.MailIntegration.Settings.MailboxKinds.Imap, name: "Other");

        await _setup.Kit.ChangeMailboxAsync(other.Id, entry => entry.SmtpHost = "smtp.other.test");

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);

        Assert.Contains("The mailbox that received this mail can't send", refusal);
        Assert.Empty(_setup.Servers.Sent);
        Assert.Null(await _setup.ReplyMarkAsync(received.TaskId));
    }

    [Fact]
    public async Task A_task_that_did_not_come_from_a_mail_is_refused()
    {
        var id = await AddPlainTaskAsync();

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, id, "Thanks", HttpStatusCode.Conflict);

        await _setup.WithDbAsync(db => db.LocalItems.Where(item => item.Id == id).ExecuteDeleteAsync());

        Assert.Contains("This task didn't come from a mail.", refusal);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_task_whose_stored_mail_is_gone_is_refused()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.WithDbAsync(db => db.MailMessages.Where(row => row.MailboxId == received.MailboxId).ExecuteDeleteAsync());

        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, "Thanks", HttpStatusCode.Conflict);

        Assert.Contains("stored copy of this mail is gone", refusal);
        Assert.Empty(_setup.Servers.Sent);
    }

    [Theory]
    [InlineData("   ")]
    [InlineData(null)]
    public async Task A_reply_without_text_or_over_the_limit_is_refused(string? text)
    {
        var received = await _setup.ReceiveAsync();

        await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, text!, HttpStatusCode.BadRequest);
        await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, received.TaskId, new string('x', MailReplies.TextMax + 1), HttpStatusCode.BadRequest);

        Assert.Empty(_setup.Servers.Sent);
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

    private async Task<string> AddPlainTaskAsync()
    {
        var id = $"WT-{Random.Shared.Next(800_000, 899_999)}";

        await _setup.WithDbAsync(db =>
        {
            db.LocalItems.Add(new LocalItem { Id = id, Kind = ItemKinds.Docs, Vault = PowerLoomHost.Vault, Title = "Typed by hand", Status = ItemStatus.Open, Assignee = "agent:tech-writer", HeldBy = "[]", Data = "{}" });

            return db.SaveChangesAsync();
        });

        return id;
    }
}
