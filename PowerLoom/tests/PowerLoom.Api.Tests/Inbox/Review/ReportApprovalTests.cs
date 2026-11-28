using System.Net;
using Alba;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Api.Tests.Docs;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence.Entities;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class ReportApprovalTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly ReviewTestSetup _setup = new(host);

    private ReceiverTestSetup Receiver => _setup.Receiver;

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => Receiver.ResetAsync();

    [Fact]
    public async Task An_approved_issue_is_added_to_the_register_of_the_tasks_vault_and_the_settings_project_naming_the_report_but_not_its_sender()
    {
        var id = await _setup.ReceiveAsync();

        var approved = await _setup.ApproveAsync(id, ReviewTestSetup.Issue());

        var (vault, record) = Assert.Single(Receiver.Capture.Added);
        var row = await Receiver.RowAsync(id);

        Assert.Equal((PowerLoomHost.Vault, "powerloom", "issues", "The board stays empty"), (vault, record.Project, record.Kind, record.Title));
        Assert.Equal($"The board shows no tasks. (From problem report PR-{id.ToString("N")[..8]}.)", record.Text);
        Assert.Equal(new ApprovedReport("OQ-007", false, null), approved);
        Assert.Equal(("approved", "OQ-007", (DateTime?)null), (row.Status, row.RecordRef, row.RepliedAt));
        Assert.NotNull(row.ReplySkippedAt);
        Assert.Empty(Receiver.Servers.Sent);
    }

    [Fact]
    public async Task An_approved_question_keeps_its_default_and_options()
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.ProposeAsync(id, """{"type":"none","title":"","text":"","default":[],"options":[]}""", "The draft.");
        await _setup.ApproveAsync(id, new ReportProposal(ReportRecordTypes.Question, "Say why?", "It stays empty.", ["Yes."], ["No."]));

        var record = Assert.Single(Receiver.Capture.Added).Record;

        Assert.Equal("questions", record.Kind);
        Assert.Equal(["Yes."], record.Default);
        Assert.Equal(["No."], record.Options);
        Assert.Equal("The draft.", (await Receiver.RowAsync(id)).ReplyText);
    }

    [Fact]
    public async Task An_approved_www_record_is_a_complaint_from_the_report_and_reaches_the_log()
    {
        var logPath = Path.Combine(host.VaultRoot, "www-log.md");
        var id = await _setup.ReceiveAsync();
        var record = new ReportProposal(ReportRecordTypes.Www, "The board stayed empty", Fault: "Agent", Planned: "Tasks show", Happened: "Nothing showed");
        ApprovedReport? approved = null;

        await File.WriteAllTextAsync(logPath, WwwLogTests.EmptyLog);
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => approved = await _setup.ApproveAsync(id, record)));

        var stored = await Receiver.WithDbAsync(db => db.WwwRecords.AsNoTracking().OrderByDescending(row => row.Id).FirstAsync());

        Assert.Equal((PowerLoomHost.Vault, "powerloom", "complaint", "Agent", $"problem report PR-{id.ToString("N")[..8]}"), (stored.Vault, stored.Project, stored.Kind, stored.Fault, stored.Source));
        Assert.Equal($"www-record {stored.Id}", approved!.RecordRef);
        Assert.Contains("The board stayed empty", await File.ReadAllTextAsync(logPath));
    }

    [Theory]
    [InlineData(ReportRecordTypes.Duplicate, "KI-012")]
    [InlineData(ReportRecordTypes.None, null)]
    public async Task A_duplicate_or_no_record_writes_nothing_and_needs_no_project(string type, string? reference)
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.WithDbAsync(db => db.Configs.Where(row => row.Key == ProblemReportRecordsSetting.Key).ExecuteDeleteAsync());

        var approved = await _setup.ApproveAsync(id, new ReportProposal(type, DuplicateOf: reference));
        var row = await Receiver.RowAsync(id);

        Assert.Equal(reference, approved.RecordRef);
        Assert.Equal(("approved", reference), (row.Status, row.RecordRef));
        Assert.Empty(Receiver.Capture.Added);
    }

    [Theory]
    [InlineData("epic", "A title", "A text")]
    [InlineData("issue", "", "A text")]
    [InlineData("issue", "Two\nlines", "A text")]
    [InlineData("question", "A title", " ")]
    [InlineData("www", "A title", "A text")]
    [InlineData("duplicate", "A title", "A text")]
    [InlineData("duplicate", "A title", "A text", "see KI-012")]
    [InlineData("duplicate", "A title", "A text", "PR-1")]
    [InlineData("duplicate", "A title", "A text", "ki-012")]
    [InlineData("duplicate", "A title", "A text", "KI-")]
    public async Task An_incomplete_record_is_refused_and_the_report_stays(string type, string title, string text, string? duplicateOf = null)
    {
        var id = await _setup.ReceiveAsync();

        await _setup.ApproveRefusedAsync(id, new ReportProposal(type, title, text, DuplicateOf: duplicateOf), HttpStatusCode.BadRequest);

        Assert.Equal("received", (await Receiver.RowAsync(id)).Status);
        Assert.Empty(Receiver.Capture.Added);
    }

    [Fact]
    public async Task A_record_the_vault_refuses_gives_the_report_back()
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.ProposeAsync(id, """{"type":"issue"}""");
        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue("reject: no such project"), HttpStatusCode.BadRequest);
        await _setup.ApproveRefusedAsync(id, new ReportProposal(ReportRecordTypes.Www, "A title", Fault: "Nobody", Planned: "Planned", Happened: "Happened"), HttpStatusCode.BadRequest);

        var row = await Receiver.RowAsync(id);

        Assert.Equal(("proposed", (string?)null), (row.Status, row.RecordRef));
    }

    [Fact]
    public async Task A_record_without_a_project_to_go_to_is_refused()
    {
        var id = await _setup.ReceiveAsync();

        await Receiver.WithDbAsync(db => db.Configs.Where(row => row.Key == ProblemReportRecordsSetting.Key).ExecuteDeleteAsync());
        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);

        Assert.Equal("received", (await Receiver.RowAsync(id)).Status);
    }

    [Fact]
    public async Task A_report_is_approved_once_and_once_answered_cant_be_dismissed()
    {
        var id = await _setup.ReceiveAsync();

        await _setup.ApproveAsync(id, ReviewTestSetup.Issue(), "Thanks.");

        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);
        await _setup.DismissAsync(id, HttpStatusCode.Conflict);
        Assert.Single(Receiver.Capture.Added);
    }

    [Fact]
    public async Task A_dismissed_report_records_nothing_and_cant_be_approved()
    {
        var id = await _setup.ReceiveAsync();

        await _setup.DismissAsync(id);

        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);
        Assert.Equal("dismissed", (await Receiver.RowAsync(id)).Status);
        Assert.Empty(Receiver.Capture.Added);
    }

    [Fact]
    public async Task A_refused_mail_cant_be_approved()
    {
        await Receiver.ReceiveAsync(new MailParts(null));

        var refused = Assert.Single(await Receiver.ReceivedAsync());

        await _setup.ApproveRefusedAsync(refused.Id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);

        Assert.Equal(ReceivedProblemReport.RefusedStatus, (await Receiver.RowAsync(refused.Id)).Status);
    }

    [Fact]
    public async Task A_report_whose_task_is_gone_cant_get_a_record_written()
    {
        var id = await _setup.ReceiveAsync();
        var taskId = (await Receiver.RowAsync(id)).TaskId!;

        await Receiver.WithDbAsync(db => db.Attachments.Where(file => file.ItemId == taskId).ExecuteDeleteAsync());
        await Receiver.WithDbAsync(db => db.LocalItems.Where(item => item.Id == taskId).ExecuteDeleteAsync());
        await _setup.ApproveRefusedAsync(id, ReviewTestSetup.Issue(), HttpStatusCode.Conflict);

        Assert.Equal("received", (await Receiver.RowAsync(id)).Status);
    }

    [Fact]
    public async Task An_unknown_report_cant_be_approved_or_dismissed()
    {
        await _setup.ApproveRefusedAsync(Guid.CreateVersion7(), ReviewTestSetup.Issue(), HttpStatusCode.NotFound);
        await _setup.DismissAsync(Guid.CreateVersion7(), HttpStatusCode.NotFound);
    }
}
