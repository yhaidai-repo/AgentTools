using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Client.Models;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Reports;

[Collection(PowerLoomCollection.Name)]
public sealed class ProblemReportSendTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly ProblemReportTestSetup setup = new(host);

    public async Task InitializeAsync()
    {
        await setup.ResetAsync();
        setup.UseReportAddress(ProblemReportTestSetup.ReportAddress);
        await setup.ConnectAccountAsync();
    }

    public Task DisposeAsync() => setup.ResetAsync();

    [Fact]
    public async Task Sending_mails_the_previewed_report_from_the_default_mailbox_with_its_files()
    {
        var draft = await setup.DraftAsync(("board.png", "image/png", [1, 2, 3]));

        var check = await SendOkAsync(draft.Id);
        var mail = Assert.Single(setup.Servers.Sent);
        var stored = Assert.Single(await setup.StoredAsync());

        Assert.True(check.Ok);
        Assert.Equal(ProblemReportTestSetup.AccountAddress, Assert.Single(setup.Servers.SentFrom).Account);
        Assert.Equal((draft.To, draft.Subject, draft.Text), (mail.To, mail.Subject, mail.Text));
        Assert.Equal("1", Assert.Single(mail.Headers, header => header.Key == "X-PowerLoom-Report").Value);
        Assert.Equal(["board.png", "report.json"], mail.Files.Select(file => file.Name));
        Assert.Equal(["image/png", "application/json"], mail.Files.Select(file => file.MediaType));
        Assert.Equal([1, 2, 3], mail.Files[0].Content);
        Assert.Equal(stored.ReportJson, Encoding.UTF8.GetString(mail.Files[1].Content));
        Assert.Equal(draft.Files.Select(file => file.Size), mail.Files.Select(file => file.Content.Length));
        Assert.Equal(SentProblemReport.SentStatus, stored.Status);
        Assert.NotNull(stored.SentAt);
        Assert.Null(stored.Error);
    }

    [Fact]
    public async Task A_report_is_sent_only_once()
    {
        var draft = await setup.DraftAsync();

        await SendOkAsync(draft.Id);

        using var again = await setup.SendAsync(draft.Id);

        await AssertRefusedAsync(again, HttpStatusCode.Conflict, "already sent");
        Assert.Single(setup.Servers.Sent);
    }

    [Fact]
    public async Task A_second_send_while_one_is_under_way_is_refused()
    {
        var draft = await setup.DraftAsync();
        var gate = new TaskCompletionSource();

        setup.Servers.SendGate = gate.Task;

        var first = setup.SendAsync(draft.Id);
        await UntilAsync(() => setup.Servers.Sent.Count == 1);
        using var second = await setup.SendAsync(draft.Id).WaitAsync(Timeout);
        gate.SetResult();
        using var delivered = await first.WaitAsync(Timeout);

        await AssertRefusedAsync(second, HttpStatusCode.Conflict, "Another problem report is being sent");
        Assert.Equal(HttpStatusCode.OK, delivered.StatusCode);
        Assert.Single(setup.Servers.Sent);
    }

    [Fact]
    public async Task A_failed_send_keeps_the_draft_with_the_error_and_it_can_be_sent_again()
    {
        var draft = await setup.DraftAsync();

        setup.Servers.SendFailure = "SMTP refused the sign-in.";

        var failed = await SendOkAsync(draft.Id);
        var afterFailure = Assert.Single(await setup.StoredAsync());

        setup.Servers.SendFailure = null;
        var retried = await SendOkAsync(draft.Id);
        var afterRetry = Assert.Single(await setup.StoredAsync());

        Assert.Equal(new MailServerCheck(false, "SMTP refused the sign-in."), failed);
        Assert.Equal((SentProblemReport.DraftStatus, "SMTP refused the sign-in."), (afterFailure.Status, afterFailure.Error));
        Assert.Null(afterFailure.SentAt);
        Assert.True(retried.Ok);
        Assert.Equal((SentProblemReport.SentStatus, null), (afterRetry.Status, afterRetry.Error));
    }

    [Fact]
    public async Task An_unknown_report_is_not_found()
    {
        using var response = await setup.SendAsync(Guid.CreateVersion7());

        await AssertRefusedAsync(response, HttpStatusCode.NotFound, "There is no problem report");
    }

    [Fact]
    public async Task A_draft_older_than_an_hour_can_t_be_sent()
    {
        var old = await setup.DraftAsync();
        var recent = await setup.DraftAsync();

        await setup.AgeAsync(old.Id, TimeSpan.FromMinutes(61));
        await setup.AgeAsync(recent.Id, TimeSpan.FromMinutes(59));

        using var refused = await setup.SendAsync(old.Id);
        var sent = await SendOkAsync(recent.Id);

        await AssertRefusedAsync(refused, HttpStatusCode.Conflict, "older than 1 hour");
        Assert.True(sent.Ok);
        Assert.Single(setup.Servers.Sent);
    }

    [Fact]
    public async Task The_sixth_report_of_a_utc_day_is_refused()
    {
        await StoreSentAsync(5, DateTime.UtcNow.Date);
        var draft = await setup.DraftAsync();

        using var response = await setup.SendAsync(draft.Id);

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "5 reports were already sent today");
        Assert.Empty(setup.Servers.Sent);
    }

    [Fact]
    public async Task Yesterday_s_reports_and_failed_sends_don_t_count_toward_the_day_s_cap()
    {
        await StoreSentAsync(4, DateTime.UtcNow.Date);
        await StoreSentAsync(3, DateTime.UtcNow.Date.AddSeconds(-1));
        var failing = await setup.DraftAsync();
        var fifth = await setup.DraftAsync();

        setup.Servers.SendFailure = "No answer.";
        await SendOkAsync(failing.Id);
        setup.Servers.SendFailure = null;

        var check = await SendOkAsync(fifth.Id);

        Assert.True(check.Ok);
    }

    [Fact]
    public async Task A_draft_can_t_be_sent_once_the_report_address_is_gone()
    {
        var draft = await setup.DraftAsync();

        setup.UseReportAddress("");

        using var response = await setup.SendAsync(draft.Id);

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "PROBLEM_REPORT_ADDRESS");
        Assert.Empty(setup.Servers.Sent);
    }

    [Fact]
    public async Task A_draft_can_t_be_sent_once_no_mailbox_can_send()
    {
        var draft = await setup.DraftAsync();

        await setup.ResetMailboxesAsync();

        using var response = await setup.SendAsync(draft.Id);

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "No mailbox can send mail");
        Assert.Empty(setup.Servers.Sent);
    }

    private async Task<MailServerCheck> SendOkAsync(Guid id)
    {
        using var response = await setup.SendAsync(id);

        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());

        return (await response.Content.ReadFromJsonAsync<MailServerCheck>())!;
    }

    private async Task StoreSentAsync(int count, DateTime sentAt)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.AddRange(Enumerable.Range(1, count).Select(_ => SentAt(sentAt)));
        await db.SaveChangesAsync();
    }

    private static SentProblemReport SentAt(DateTime sentAt)
    {
        return new SentProblemReport { Id = Guid.CreateVersion7(), Vault = PowerLoomHost.Vault, Actor = "chat", Title = "Earlier", ReportJson = "{}", MailText = "Earlier", Status = SentProblemReport.SentStatus, SentAt = sentAt };
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response, HttpStatusCode status, string detail)
    {
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(status, response.StatusCode);
        Assert.Contains(detail, body);
    }

    private static async Task UntilAsync(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow + Timeout;

        while (!condition() && DateTime.UtcNow < deadline)
        {
            await Task.Delay(20);
        }

        Assert.True(condition(), "the condition wasn't met in time");
    }
}
