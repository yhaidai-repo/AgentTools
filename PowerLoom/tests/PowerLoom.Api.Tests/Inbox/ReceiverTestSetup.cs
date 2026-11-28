using System.Text.Json.Nodes;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using PowerLoom.Api.Tests.Mail;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Inbox;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;

namespace PowerLoom.Api.Tests.Inbox;

// What the receiver tests share: a mailbox that reads mail and can send, a flow whose first node is the report desk (task kind
// problem-report) fired by report mails, and the stored rows. The report desk agent is seeded as the app seeds it (disabled), so no run starts.
internal sealed class ReceiverTestSetup(PowerLoomHost host)
{
    public const string Agent = "report-desk";
    public const string Kind = ProblemReportIntake.TaskKind;
    public const string Project = "powerloom";

    public MailTestKit Kit { get; } = new(host);

    public FakeMailSender Servers => host.Host.Services.GetRequiredService<FakeMailSender>();

    public FakeVaultCapture Capture => host.Host.Services.GetRequiredService<FakeVaultCapture>();

    // The app's own options object: a test that changes it puts it back.
    public ReportReceivingOptions ReceivingOptions => host.Host.Services.GetRequiredService<IOptions<ReportReceivingOptions>>().Value;

    public FakeMailbox Mailbox { get; private set; } = null!;

    public string MailboxId { get; private set; } = "";

    public string Flow { get; private set; } = "";

    // The report desk flow with its mailbox, the sender trusted and the mailbox's first sync done (it only marks where the mailbox ends).
    public async Task StartAsync(string[]? trusted = null)
    {
        await Kit.SeedAgentAsync(Agent, Kind);

        var (connection, mailbox) = await Kit.ConnectAsync(MailboxKinds.Imap);

        await Kit.ChangeMailboxAsync(connection.Id, mailboxConnection => mailboxConnection.SmtpHost = "smtp.example.com");
        Mailbox = mailbox;
        MailboxId = connection.Id;
        Flow = await Kit.SaveFlowAsync("Report desk", new MailTriggerFilter(null, "[PowerLoom report]"), Agent, Kind);
        await Kit.TrustAsync(trusted ?? [ReportMails.Sender]);
        await Kit.SyncAsync();
    }

    public async Task ChooseProjectAsync(string project = Project)
    {
        await host.Host.PutJson(new SaveRecordSettingsRequest(project), "/api/problem-reports/record-settings").Receive<ProblemReportRecordsSetting>();
    }

    // A valid report mail, received and handled by the mail sync: the flow starts its report desk task.
    public async Task<Guid> ReceiveReportAsync(params (string Name, string Type, byte[] Content)[] files)
    {
        var reportId = Guid.CreateVersion7();

        await ReceiveAsync(new MailParts(ReportMails.Json(ReportMails.Document(reportId)), Files: files));

        return reportId;
    }

    public async Task ReceiveAsync(MailParts parts, string from = ReportMails.Sender)
    {
        Mailbox.Add(ReportMails.Mail(parts, from: from), DateTimeOffset.UtcNow);
        await Kit.SyncAsync();
    }

    public Task<List<ReceivedProblemReport>> ReceivedAsync()
    {
        return WithDbAsync(db => db.Set<ReceivedProblemReport>().AsNoTracking().Include(report => report.Files).OrderBy(report => report.CreatedAt).ThenBy(report => report.MessageId).ToListAsync());
    }

    public async Task<ReceivedProblemReport> RowAsync(Guid id) => (await ReceivedAsync()).Single(report => report.Id == id);

    public Task<LocalItem> TaskAsync(string id) => WithDbAsync(db => db.LocalItems.AsNoTracking().SingleAsync(item => item.Id == id));

    public Task<List<Attachment>> FilesOfAsync(string taskId)
    {
        return WithDbAsync(db => db.Attachments.AsNoTracking().Where(file => file.ItemId == taskId).OrderBy(file => file.Id).ToListAsync());
    }

    public async Task<FlowExecution> ExecutionOfAsync(string taskId)
    {
        var executions = await Kit.ExecutionsAsync(Flow);

        return executions.Single(execution => execution.ItemId == taskId);
    }

    // What the report desk agent leaves on a report.
    public Task ProposeAsync(Guid id, string proposal, string? reply = null)
    {
        return WithDbAsync(db => db.Set<ReceivedProblemReport>().Where(report => report.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(report => report.Status, ReceivedProblemReport.ProposedStatus)
            .SetProperty(report => report.Proposal, proposal)
            .SetProperty(report => report.ReplyText, reply)));
    }

    public async Task ResetAsync()
    {
        Servers.Reset();
        Capture.Added.Clear();
        Capture.AddGate = Task.CompletedTask;
        await Kit.CleanAsync();
        await WithDbAsync(db => db.Set<ReceivedProblemReport>().ExecuteDeleteAsync());
        await WithDbAsync(db => db.Configs.Where(row => row.Key == ProblemReportRecordsSetting.Key || row.Key == MailDefaultSetting.Key).ExecuteDeleteAsync());
        await WithDbAsync(db => db.Database.ExecuteSqlAsync($"delete from agent_config.agent where id = {Agent}"));
    }

    public async Task<T> WithDbAsync<T>(Func<PowerLoomDbContext, Task<T>> action)
    {
        using var scope = host.Host.Services.CreateScope();

        return await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }

    public async Task WithDbAsync(Func<PowerLoomDbContext, Task> action)
    {
        using var scope = host.Host.Services.CreateScope();

        await action(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>());
    }
}
