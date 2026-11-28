using System.Net;
using System.Text.Json;
using Alba;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;

namespace PowerLoom.Api.Tests.Inbox.Review;

[Collection(PowerLoomCollection.Name)]
public sealed class ReceivedReportTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ReviewTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.StartAsync();

    public Task DisposeAsync() => _setup.Receiver.ResetAsync();

    [Fact]
    public async Task The_list_names_each_report_by_its_title_newest_first_and_filters_by_status()
    {
        var received = await _setup.ReceiveAsync();

        await _setup.Receiver.ReceiveAsync(new MailParts(null));

        var all = await ListAsync(ReviewTestSetup.ListPath);
        var refused = Assert.Single(await ListAsync($"{ReviewTestSetup.ListPath}?status=refused"));
        var accepted = all.Single(report => report.Id == received);

        Assert.Equal([refused.Id, received], all.Select(report => report.Id));
        Assert.Equal("[PowerLoom report] The board stays empty (PR-1)", refused.Title);
        Assert.Equal(($"PR-{received.ToString("N")[..8]}", ReportMails.Sender, "The board stays empty", "received"), (accepted.Reference, accepted.Sender, accepted.Title, accepted.Status));
        Assert.Empty(await ListAsync($"{ReviewTestSetup.ListPath}?status=approved"));
    }

    [Fact]
    public async Task The_detail_shows_the_report_its_files_and_the_proposal()
    {
        var id = await _setup.ReceiveAsync(("screen.png", "image/png", ReportMails.Png));

        await _setup.Receiver.ProposeAsync(id, """{"type":"question","title":"Should the board say why?","text":"It stays empty.","default":["Yes."],"options":["No."],"reason":"New."}""", "Thanks.");

        var detail = await DetailAsync(id);
        var file = Assert.Single(detail.Files);

        Assert.Equal(("proposed", "Thanks.", (string?)null, (string?)null), (detail.Status, detail.ReplyText, detail.Reason, detail.RecordRef));
        Assert.Equal((await _setup.Receiver.RowAsync(id)).TaskId, detail.TaskId);
        Assert.Equal(("The board stays empty", "agent-misbehaviour", "major", "Opened the board."), (detail.Report!.Title, detail.Report.Kind, detail.Report.Severity, detail.Report.WhatIDid));
        Assert.Equal(JsonValueKind.Object, detail.Report.Diagnostics.ValueKind);
        Assert.Equal(("screen.png", ReportMails.Png.Length), (file.Name, file.Size));
        Assert.Equal(("question", "Should the board say why?", "New."), (detail.Proposal!.Type, detail.Proposal.Title, detail.Proposal.Reason));
        Assert.Equal(["Yes."], detail.Proposal.Default!);
        Assert.Equal(["No."], detail.Proposal.Options!);
    }

    [Theory]
    [InlineData("[1, 2]")]
    [InlineData("""{"title":"No type"}""")]
    [InlineData("""{"type":"epic"}""")]
    [InlineData("""{"type":"issue","default":"not a list"}""")]
    public async Task An_unreadable_proposal_shows_as_none(string proposal)
    {
        var id = await _setup.ReceiveAsync();

        await _setup.Receiver.ProposeAsync(id, proposal);

        Assert.Null((await DetailAsync(id)).Proposal);
    }

    [Fact]
    public async Task A_file_downloads_as_an_attachment_with_its_media_type_and_only_under_its_own_report()
    {
        var id = await _setup.ReceiveAsync(("screen.png", "image/png", ReportMails.Png));
        var file = Assert.Single((await DetailAsync(id)).Files);
        using var client = host.Host.Server.CreateClient();

        var response = await client.GetAsync($"{ReviewTestSetup.ReportPath(id)}/files/{file.Id}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("image/png", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("attachment", response.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("screen.png", response.Content.Headers.ContentDisposition.FileNameStar);
        Assert.Equal(ReportMails.Png, await response.Content.ReadAsByteArrayAsync());
        await _setup.GetRefusedAsync($"{ReviewTestSetup.ReportPath(Guid.CreateVersion7())}/files/{file.Id}", HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("page.html", "text/plain")]
    [InlineData("screen.exe", "image/png")]
    [InlineData("data.png", "application/json")]
    public async Task A_file_whose_extension_disagrees_with_its_type_downloads_as_plain_bytes_never_sniffed(string name, string type)
    {
        var id = await _setup.ReceiveAsync((name, type, ReportMails.Png));
        var file = Assert.Single((await DetailAsync(id)).Files);
        using var client = host.Host.Server.CreateClient();

        var response = await client.GetAsync($"{ReviewTestSetup.ReportPath(id)}/files/{file.Id}");

        Assert.Equal("application/octet-stream", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("attachment", response.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Theory]
    [InlineData("")]
    [InlineData("?status=received")]
    [InlineData("/0198a000-0000-7000-8000-000000000000")]
    [InlineData("/0198a000-0000-7000-8000-000000000000/files/0198a000-0000-7000-8000-000000000001")]
    public async Task Reading_received_reports_needs_the_service_token(string rest)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Get.Url($"{ReviewTestSetup.ListPath}{rest}");
            scenario.WithRequestHeader(PowerLoomHost.AnonymousMarker, "1");
            scenario.StatusCodeShouldBe(HttpStatusCode.Unauthorized);
        });
    }

    [Fact]
    public async Task An_unknown_report_is_not_found()
    {
        await _setup.GetRefusedAsync(ReviewTestSetup.ReportPath(Guid.CreateVersion7()), HttpStatusCode.NotFound);
    }

    private async Task<List<ReceivedReportSummary>> ListAsync(string url)
    {
        var result = await host.Host.GetAsJson<List<ReceivedReportSummary>>(url);

        return result!;
    }

    private async Task<ReceivedReportDetail> DetailAsync(Guid id)
    {
        var result = await host.Host.GetAsJson<ReceivedReportDetail>(ReviewTestSetup.ReportPath(id));

        return result!;
    }
}
