using System.Net;
using System.Text;
using System.Text.Json;
using PowerLoom.MailIntegration.Features.Reports.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Reports;

[Collection(PowerLoomCollection.Name)]
public sealed class ProblemReportDraftTests(PowerLoomHost host) : IAsyncLifetime
{
    private readonly ProblemReportTestSetup setup = new(host);

    public async Task InitializeAsync()
    {
        await setup.ResetAsync();
        setup.UseReportAddress(ProblemReportTestSetup.ReportAddress);
        await setup.ConnectAccountAsync();
    }

    public Task DisposeAsync() => setup.ResetAsync();

    [Fact]
    public async Task A_draft_previews_the_mail_and_sends_nothing()
    {
        var before = DateTime.UtcNow;

        var draft = await setup.DraftAsync(("board.png", "image/png", [1, 2, 3]), ("run.log", "text/plain", "line"u8.ToArray()));
        var stored = Assert.Single(await setup.StoredAsync());
        var reference = $"PR-{draft.Id.ToString("N")[..8]}";

        Assert.Equal(ProblemReportTestSetup.ReportAddress, draft.To);
        Assert.Equal($"[PowerLoom report] The board stays empty ({reference})", draft.Subject);
        Assert.Equal(["board.png", "run.log", "report.json"], draft.Files.Select(file => file.Name));
        Assert.Equal([3, 4, Encoding.UTF8.GetByteCount(stored.ReportJson)], draft.Files.Select(file => file.Size));
        Assert.Equal(stored.CreatedAt.AddHours(1), draft.ExpiresAt);
        Assert.InRange(draft.ExpiresAt, before.AddMinutes(55), DateTime.UtcNow.AddMinutes(65));
        Assert.Equal(draft.Text, stored.MailText);
        Assert.Equal((SentProblemReport.DraftStatus, PowerLoomHost.Vault, "chat"), (stored.Status, stored.Vault, stored.Actor));
        Assert.Null(stored.SentAt);
        Assert.Equal(7, stored.Id.Version);
        Assert.Empty(setup.Servers.Sent);
    }

    [Fact]
    public async Task The_mail_text_holds_the_fields_and_a_summary_of_the_diagnostics()
    {
        var draft = await setup.DraftAsync();

        Assert.Contains("Kind: agent-misbehaviour", draft.Text);
        Assert.Contains("Severity: major", draft.Text);
        Assert.Contains("What I did\nOpened the board.", draft.Text);
        Assert.Contains("Expected\nThe tasks show.", draft.Text);
        Assert.Contains("Actual\nNothing shows.", draft.Text);
        Assert.Contains("Steps\n1. Open PowerLoom\n2. Open the board", draft.Text);
        Assert.Contains("Workaround\nReload the page.", draft.Text);
        Assert.Contains("- errors: 2 item(s)", draft.Text);
        Assert.Contains("- status: database, runner", draft.Text);
        Assert.Contains($"{await setup.LatestMigrationAsync()}, built ", draft.Text);
    }

    [Fact]
    public async Task The_stored_report_carries_its_id_the_fields_and_the_backend_s_build()
    {
        var draft = await setup.DraftAsync();
        var stored = Assert.Single(await setup.StoredAsync());

        using var json = JsonDocument.Parse(stored.ReportJson);
        var root = json.RootElement;
        var build = root.GetProperty("build");

        Assert.Equal(1, root.GetProperty("schemaVersion").GetInt32());
        Assert.Equal(draft.Id, root.GetProperty("reportId").GetGuid());
        Assert.Equal(await setup.LatestMigrationAsync(), build.GetProperty("migration").GetString());
        Assert.InRange(build.GetProperty("builtAt").GetDateTime(), DateTime.UtcNow.AddDays(-1), DateTime.UtcNow);
        Assert.Equal("agent-misbehaviour", root.GetProperty("report").GetProperty("kind").GetString());
        Assert.Equal(2, root.GetProperty("report").GetProperty("diagnostics").GetProperty("errors").GetArrayLength());
    }

    [Fact]
    public async Task Without_a_report_address_a_draft_is_refused()
    {
        setup.UseReportAddress("");

        using var response = await setup.PostDraftAsync(SampleReport.Text());

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "PROBLEM_REPORT_ADDRESS");
    }

    [Fact]
    public async Task Without_a_mailbox_that_can_send_a_draft_is_refused()
    {
        await setup.ResetAsync();
        setup.UseReportAddress(ProblemReportTestSetup.ReportAddress);

        using var response = await setup.PostDraftAsync(SampleReport.Text());

        await AssertRefusedAsync(response, HttpStatusCode.Conflict, "No mailbox can send mail");
    }

    [Fact]
    public async Task A_report_for_something_that_is_not_a_vault_is_refused()
    {
        using var response = await setup.PostDraftAsync(SampleReport.Text(report => report["vault"] = "no-such-vault"));

        await AssertRefusedAsync(response, HttpStatusCode.BadRequest, "no-such-vault isn't a vault.");
    }

    [Fact]
    public async Task A_post_without_a_report_is_refused()
    {
        using var response = await setup.PostDraftAsync(null, ("run.log", "text/plain", [1]));

        await AssertRefusedAsync(response, HttpStatusCode.BadRequest, "The report field is missing");
    }

    [Fact]
    public async Task Invalid_content_stores_nothing()
    {
        using var response = await setup.PostDraftAsync(SampleReport.Text(report => report["title"] = new string('a', 121)));

        await AssertRefusedAsync(response, HttpStatusCode.BadRequest, "title is longer than 120 characters.");
    }

    [Fact]
    public async Task A_refused_file_stores_nothing()
    {
        using var response = await setup.PostDraftAsync(SampleReport.Text(), ("fine.txt", "text/plain", [1]), ("tool.exe", "application/octet-stream", [1]));

        await AssertRefusedAsync(response, HttpStatusCode.BadRequest, "tool.exe: unsupported file type.");
    }

    [Fact]
    public async Task A_file_name_with_a_folder_keeps_only_the_name()
    {
        var draft = await setup.DraftAsync(("logs/run.log", "text/plain", [1]));

        Assert.Equal("run.log", draft.Files[0].Name);
    }

    [Fact]
    public async Task Diagnostics_at_the_edge_of_what_the_database_takes_are_stored()
    {
        var report = SampleReport.Text(content => content["diagnostics"] = "HERE").Replace("\"HERE\"", """{"emoji":"😀","big":1e300,"nested":[[[{"a":null}]]]}""", StringComparison.Ordinal);

        using var response = await setup.PostDraftAsync(report);

        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
    }

    private async Task AssertRefusedAsync(HttpResponseMessage response, HttpStatusCode status, string detail)
    {
        var body = await response.Content.ReadAsStringAsync();

        Assert.Equal(status, response.StatusCode);
        Assert.Contains(detail, JsonDocument.Parse(body).RootElement.GetProperty("detail").GetString());
        Assert.Empty(await setup.StoredAsync());
    }
}
