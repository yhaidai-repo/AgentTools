using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using MimeKit;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.MailIntegration.Features.Replies.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Mail.Replies;

// What the mail reply tests share: a mail New mail flows turned into tasks, the two reply endpoints, and the person's answer to a
// proposed reply.
internal sealed class MailReplyTestSetup(PowerLoomHost host)
{
    public const string Sender = "Reporter@Vendor.test";
    public const string Recipient = "reporter@vendor.test";
    public const string Subject = "Wrong total";
    public const string ChatActor = "claude-code";
    public const string RepliesPath = "/api/mail/replies";
    public const string ProposalsPath = "/api/mail/replies/proposals";

    private readonly List<long> _runs = [];

    public MailTestKit Kit { get; } = new(host);

    public FakeMailSender Servers => host.Host.Services.GetRequiredService<FakeMailSender>();

    // A trusted sender's mail in an IMAP mailbox, and the task each of the flows made for it.
    public async Task<ReceivedMailTask> ReceiveAsync(bool canSend = true, int flows = 1, string subject = Subject)
    {
        var (connection, mailbox) = await Kit.ConnectAsync(MailboxKinds.Imap, name: "Reports");

        if (canSend)
            await Kit.ChangeMailboxAsync(connection.Id, entry => entry.SmtpHost = "smtp.vendor.test");

        var flowIds = new List<string>();

        for (var number = 1; number <= flows; number++)
        {
            flowIds.Add(await Kit.SaveFlowAsync($"Replies {number}", new MailTriggerFilter(null, subject)));
        }

        await Kit.TrustAsync(Sender);
        await Kit.SyncAsync();

        var mail = mailbox.Add(subject, Sender, "The total is wrong.", DateTimeOffset.UtcNow);

        await Kit.SyncAsync();

        using var stream = new MemoryStream(mailbox.EmlOf(mail));
        using var message = await MimeMessage.LoadAsync(stream);

        return new ReceivedMailTask(await TasksOfAsync(flowIds), flowIds, connection.Id, mail.MessageId, message.MessageId!);
    }

    // The stored copy of the mail, changed as if it had arrived so.
    public Task RewriteMailAsync(string mailboxId, Action<MimeMessage> change)
    {
        return WithDbAsync(async db =>
        {
            var row = await db.MailMessages.SingleAsync(mail => mail.MailboxId == mailboxId);

            using var stored = new MemoryStream(row.Eml!);
            using var message = await MimeMessage.LoadAsync(stored);
            using var changed = new MemoryStream();

            change(message);
            await message.WriteToAsync(changed);
            row.Eml = changed.ToArray();

            return await db.SaveChangesAsync();
        });
    }

    public Task<MailMessage> StoredMailAsync(string mailboxId)
    {
        return WithDbAsync(db => db.MailMessages.AsNoTracking().SingleAsync(mail => mail.MailboxId == mailboxId));
    }

    // A running run of the task, whose approval is the one given.
    public async Task<long> StartRunAsync(string taskId, string approval)
    {
        var runId = await WithDbAsync(async db =>
        {
            await db.Database.ExecuteSqlAsync($"update local_item set data = data || jsonb_build_object('runConfig', jsonb_build_object('approval', {approval})) where id = {taskId}");

            var run = new AgentRun { ItemId = taskId, Stage = MailTestKit.Agent, Outcome = RunOutcome.Running, StartedAt = DateTime.UtcNow };

            db.AgentRuns.Add(run);
            await db.SaveChangesAsync();

            return run.Id;
        });

        _runs.Add(runId);

        return runId;
    }

    public async Task<SentMailReply> SendAsync(string taskId, string text, string actor = ChatActor, long? runId = null)
    {
        var result = await PostAsync(RepliesPath, new MailReplyRequest(taskId, text, runId), actor, HttpStatusCode.OK);

        return (await result.ReadAsJsonAsync<SentMailReply>())!;
    }

    public async Task<string> RefusedAsync(string path, string taskId, string text, HttpStatusCode status, string? actor = ChatActor, long? runId = null)
    {
        var result = await PostAsync(path, new MailReplyRequest(taskId, text, runId), actor, status);

        return await result.ReadAsTextAsync();
    }

    public async Task<string> ProposeAsync(string taskId, string text)
    {
        var result = await PostAsync(ProposalsPath, new MailReplyRequest(taskId, text), ChatActor, HttpStatusCode.OK);

        return (await result.ReadAsJsonAsync<ProposedMailReply>())!.ItemId;
    }

    // The person's answer on the item page: the button, with the reply box as it is sent (the page leaves an empty box out). Returns the
    // answer's text.
    public async Task<string> CloseAsync(string itemId, string button, HttpStatusCode status, string? reply = null, string? actor = FactProposalGuard.Person, CloseDecision decision = CloseDecision.Done, bool dryRun = false)
    {
        var request = new CloseRequest(null, decision, null, false, dryRun, AnswersOf(button, reply));
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/items/{itemId}/close");

            if (actor is not null)
                scenario.WithRequestHeader(FactProposalGuard.ActorHeader, actor);

            scenario.StatusCodeShouldBe(status);
        });

        return await result.ReadAsTextAsync();
    }

    public static Dictionary<string, JsonElement> AnswersOf(string button, string? reply)
    {
        var answers = new Dictionary<string, JsonElement> { [MailReplyProposalItem.DecisionField] = JsonSerializer.SerializeToElement(button) };

        if (reply is not null)
            answers[MailReplyProposalItem.ReplyField] = JsonSerializer.SerializeToElement(reply);

        return answers;
    }

    public Task<LocalItem> ItemAsync(string id)
    {
        return WithDbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id));
    }

    // The proposals of a task in any status, oldest first.
    public Task<List<LocalItem>> ProposalsAsync(string taskId)
    {
        return WithDbAsync(db => db.LocalItems.FromSql($"select * from local_item where data->'mailReplyProposal'->>'taskId' = {taskId}").AsNoTracking().OrderBy(item => item.CreatedAt).ToListAsync());
    }

    // The task's record of its sent reply (`data.mailReply`); null when it has none.
    public async Task<JsonElement?> ReplyMarkAsync(string taskId)
    {
        var task = await ItemAsync(taskId);

        using var data = JsonDocument.Parse(task.Data!);

        return data.RootElement.TryGetProperty("mailReply", out var mark) ? mark.Clone() : null;
    }

    public async Task<T> WithDbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    public async Task CleanAsync()
    {
        Servers.Reset();
        await WithDbAsync(db => db.Database.ExecuteSqlRawAsync("delete from local_item where data->'mailReplyProposal' is not null"));
        await WithDbAsync(db => db.AgentRuns.Where(run => _runs.Contains(run.Id)).ExecuteDeleteAsync());
        await Kit.CleanAsync();
    }

    private async Task<List<string>> TasksOfAsync(IReadOnlyList<string> flowIds)
    {
        var tasks = new List<string>();

        foreach (var flowId in flowIds)
        {
            tasks.Add(Assert.Single(await Kit.ExecutionsAsync(flowId)).ItemId!);
        }

        return tasks;
    }

    private async Task<IScenarioResult> PostAsync(string path, MailReplyRequest request, string? actor, HttpStatusCode status)
    {
        return await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl(path);

            if (actor is not null)
                scenario.WithRequestHeader(FactProposalGuard.ActorHeader, actor);

            scenario.StatusCodeShouldBe(status);
        });
    }
}
