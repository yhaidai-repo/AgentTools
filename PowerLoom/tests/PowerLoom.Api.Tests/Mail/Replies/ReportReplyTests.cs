using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using System.Net;
using System.Text.Json;

namespace PowerLoom.Api.Tests.Mail.Replies;

// One problem report gets one reply (user decision 2026-12-02): the runs of its mails (same report reference, sender and mailbox) add their
// drafts to one proposal, and the reply sent from it answers every one of those mails.
[Collection(PowerLoomCollection.Name)]
public sealed class ReportReplyTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string First = "[PowerLoom report] References ignore vault ownership (PR-01a236c5)";
    private const string Second = "[PowerLoom report] The bridge rewrites literals (PR-01a236c5)";
    private const string OtherReport = "[PowerLoom report] Totals are wrong (PR-99999999)";
    private const string PartOne = "Thanks for the report on references.";
    private const string PartTwo = "The bridge problem is noted too.";

    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task The_runs_of_one_report_s_mails_make_one_proposal_with_both_drafts()
    {
        var report = await _setup.ReceiveReportAsync(First, Second);
        var (first, second) = (report.TaskIds[0], report.TaskIds[1]);

        var firstItem = await ProposeByRunAsync(first, PartOne);
        var secondItem = await ProposeByRunAsync(second, PartTwo);
        var item = await _setup.ItemAsync(firstItem);

        Assert.Equal(firstItem, secondItem);
        Assert.Equal(ItemStatus.Open, item.Status);
        Assert.Equal($"{PartOne}\n\n{PartTwo}", ReplyDraftOf(item));
        Assert.Contains($"the mails of tasks {first}, {second}", item.Body);
        Assert.Equal((first, report.ExecutionIds[0]), (item.ParentId, item.FlowExecutionId));
        Assert.Empty(_setup.Servers.Sent);
    }

    [Fact]
    public async Task The_reply_sent_from_it_answers_every_mail_of_the_report()
    {
        var report = await _setup.ReceiveReportAsync(First, Second);
        var (first, second) = (report.TaskIds[0], report.TaskIds[1]);
        var itemId = await ProposeByRunAsync(first, PartOne);

        await ProposeByRunAsync(second, PartTwo);
        await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, "One answer to the whole report.");

        var mail = Assert.Single(_setup.Servers.Sent);
        var refusal = await _setup.RefusedAsync(MailReplyTestSetup.RepliesPath, second, "A second reply.", HttpStatusCode.Conflict);

        Assert.Equal((MailReplyTestSetup.Recipient, "One answer to the whole report."), (mail.To, mail.Text));
        Assert.NotNull(await _setup.ReplyMarkAsync(first));
        Assert.NotNull(await _setup.ReplyMarkAsync(second));
        Assert.All(await _setup.Kit.MessagesAsync(report.MailboxId), row => Assert.NotNull(row.ReplySentAt));
        Assert.Contains("A reply to this mail was already sent.", refusal);
        Assert.Single(_setup.Servers.Sent);
    }

    [Fact]
    public async Task A_failed_send_gives_every_mail_of_the_report_back()
    {
        var report = await _setup.ReceiveReportAsync(First, Second);
        var itemId = await ProposeByRunAsync(report.TaskIds[0], PartOne);

        await ProposeByRunAsync(report.TaskIds[1], PartTwo);
        _setup.Servers.SendFailure = "The server refused the mail.";

        await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.Conflict, PartOne);

        Assert.All(await _setup.Kit.MessagesAsync(report.MailboxId), AssertUnclaimed);
        Assert.Equal(ItemStatus.Open, (await _setup.ItemAsync(itemId)).Status);
    }

    [Fact]
    public async Task A_new_draft_of_a_report_mail_replaces_its_own_part()
    {
        var report = await _setup.ReceiveReportAsync(First, Second);
        var (first, second) = (report.TaskIds[0], report.TaskIds[1]);
        var itemId = await ProposeByRunAsync(first, PartOne);

        await ProposeByRunAsync(second, PartTwo);
        await ProposeByRunAsync(second, "The bridge problem, better worded.");
        await ProposeByRunAsync(first, "References, better worded.");

        var item = await _setup.ItemAsync(itemId);

        Assert.Equal("References, better worded.\n\nThe bridge problem, better worded.", ReplyDraftOf(item));
        Assert.Equal(ItemStatus.Open, item.Status);
        Assert.Single(await _setup.ProposalsAsync(first));
    }

    [Fact]
    public async Task A_copy_of_a_report_mail_s_task_replaces_that_mail_s_part_and_answers_through_it()
    {
        var report = await _setup.ReceiveReportAsync(First, Second);
        var (first, second) = (report.TaskIds[0], report.TaskIds[1]);
        var itemId = await ProposeByRunAsync(first, PartOne);

        await ProposeByRunAsync(second, PartTwo);

        var copy = await _setup.CopyTaskAsync(first);

        await ProposeByRunAsync(copy, "References, from the copy.");
        await _setup.CloseAsync(itemId, MailReplyProposalItem.Send, HttpStatusCode.OK, "One answer.");

        var item = await _setup.ItemAsync(itemId);

        Assert.Equal($"References, from the copy.\n\n{PartTwo}", ReplyDraftOf(item));
        Assert.Contains($"the mails of tasks {copy}, {second}", item.Body);
        Assert.Single(_setup.Servers.Sent);
        Assert.NotNull(await _setup.ReplyMarkAsync(copy));
        Assert.NotNull(await _setup.ReplyMarkAsync(second));
    }

    [Fact]
    public async Task Mails_of_two_reports_get_a_proposal_each()
    {
        var report = await _setup.ReceiveReportAsync(First, OtherReport);

        var firstItem = await ProposeByRunAsync(report.TaskIds[0], PartOne);
        var otherItem = await ProposeByRunAsync(report.TaskIds[1], PartTwo);

        Assert.NotEqual(firstItem, otherItem);
        Assert.Equal(PartTwo, ReplyDraftOf(await _setup.ItemAsync(otherItem)));
    }

    [Theory]
    [InlineData(First, "PR-01a236c5")]
    [InlineData("Re: [PowerLoom report] Wrong total (PR-01A236C5)", "PR-01a236c5")]
    [InlineData("Wrong total (PR-01a236c5)", null)]
    [InlineData("[PowerLoom report] Wrong total", null)]
    public void A_report_mail_is_known_by_the_reference_in_its_subject(string subject, string? expected)
    {
        Assert.Equal(expected, ProblemReportMail.ReferenceIn(subject));
    }

    private async Task<string> ProposeByRunAsync(string taskId, string text)
    {
        return await _setup.ProposeAsync(taskId, text, await _setup.StartRunAsync(taskId, "ask"));
    }

    private static string? ReplyDraftOf(LocalItem item)
    {
        using var data = JsonDocument.Parse(item.Data!);

        return data.RootElement.GetProperty("form").GetProperty("fields")[0].GetProperty("default").GetString();
    }

    private static void AssertUnclaimed(MailMessage row)
    {
        Assert.Equal(((DateTime?)null, (DateTime?)null), (row.ReplyClaimedAt, row.ReplySentAt));
    }
}
