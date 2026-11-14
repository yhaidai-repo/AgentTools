using System.Net;
using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Features.Docs.Records.Models;

namespace PowerLoom.Api.Tests.Docs;

// A chat that already has the user's yes adds a fact like a known issue; closing a fact retires it; the vault review
// marks a fact Stale or re-dates it under the register's lock.
[Collection(PowerLoomCollection.Name)]
public sealed class FactRegisterTests(PowerLoomHost host)
{
    private const string VaultApi = $"/api/vaults/{PowerLoomHost.Vault}";
    private const string Project = "factr";
    private const string FactsPath = $"{Project}/{Project}-facts.md";

    private const string Register = "# Facts\n\n"
        + "## FACT-001 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n\n"
        + "## FACT-002 The export is UTF-8\n> **Current** · Created 2026-08-01 · Updated 2026-08-01 · Re-check after 2026-10-30\n";

    private FakeVaultCapture Capture => host.Host.Services.GetRequiredService<FakeVaultCapture>();

    [Fact]
    public async Task A_chat_adds_a_fact_with_the_claim_the_place_and_the_period_it_chose()
    {
        var claim = $"Claim {Guid.NewGuid():N}";
        var request = new AddRegisterRecordRequest(Project, "facts", claim, "", null, null, null, "OrderArchiver.Run", 20);

        var added = await host.Host.PostJson(request, $"{VaultApi}/register-records").Receive<AddedRegisterRecord>();
        var record = Capture.Added.Single(entry => entry.Record.Title == claim).Record;

        Assert.Equal(new AddedRegisterRecord(FakeVaultCapture.RecordId), added);
        Assert.Equal(("facts", "OrderArchiver.Run", ""), (record.Kind, record.CheckedIn, record.Text));
        Assert.Equal(FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(20)), record.RecheckAfter);
    }

    [Fact]
    public async Task A_fact_without_a_period_gets_the_vault_s_and_a_period_out_of_range_is_refused()
    {
        var claim = $"Claim {Guid.NewGuid():N}";

        await host.Host.PostJson(new AddRegisterRecordRequest(Project, "facts", claim, "", null, null), $"{VaultApi}/register-records").Receive<AddedRegisterRecord>();
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new AddRegisterRecordRequest(Project, "facts", "Another claim", "", null, null, null, null, 0)).ToUrl($"{VaultApi}/register-records");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(FactPeriod.DefaultDays)), Capture.Added.Single(entry => entry.Record.Title == claim).Record.RecheckAfter);
        Assert.DoesNotContain(Capture.Added, entry => entry.Record.Title == "Another claim");
    }

    [Fact]
    public async Task Closing_a_fact_retires_it_and_only_a_fact_is_retired()
    {
        await WriteRegisterAsync(Register);
        await WriteRegisterAsync("# Known issues\n\n## KI-001 Wrong total\n> **Open** · Created 2026-10-01 · Updated 2026-10-01\n\n**Issue**: Sums twice.\n", $"{Project}/{Project}-known-issues.md");

        var closed = await host.Host.PostJson(new CloseRegisterRecordRequest(FactsPath, "FACT-001", "retired", null, "The archiver was removed.", "the user in a chat"), $"{VaultApi}/register-records/close").Receive<ClosedRegisterRecord>();
        var text = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));

        await ShouldFailAsync(new CloseRegisterRecordRequest(FactsPath, "FACT-002", "resolved", null, "x", "the user"));
        await ShouldFailAsync(new CloseRegisterRecordRequest($"{Project}/{Project}-known-issues.md", "KI-001", "retired", null, "x", "the user"));
        await ShouldFailAsync(new CloseRegisterRecordRequest(FactsPath, "FACT-001", "retired", null, "again", "the user"), HttpStatusCode.NotFound);

        Assert.Equal(new ClosedRegisterRecord(FactsPath, "FACT-001", "retired"), closed);
        Assert.Contains("## [RESOLVED] FACT-001 Orders are archived after 30 days\n> **Retired** · Created 2026-09-01 · Updated ", text);
        Assert.Contains("**Decision** (the user in a chat, ", text);
        Assert.Contains("## FACT-002 The export is UTF-8\n> **Current**", text);
    }

    [Fact]
    public async Task The_vault_review_marks_a_fact_stale_with_the_reason_and_a_re_date_makes_it_current_again()
    {
        await WriteRegisterAsync(Register);
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();

        var stale = await facts.MarkStaleAsync(PowerLoomHost.Vault, FactsPath, "FACT-001", "The archiver now keeps orders 60 days.", CancellationToken.None);
        var staleText = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));
        var redated = await facts.RedateAsync(PowerLoomHost.Vault, FactsPath, "FACT-001", 15, CancellationToken.None);
        var redatedText = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));
        var today = FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow));

        Assert.Equal(("Stale", "2026-11-30"), (stale.Value!.Status, stale.Value.RecheckAfter));
        Assert.Contains($"> **Stale** · Created 2026-09-01 · Updated {today} · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n**Stale because**: The archiver now keeps orders 60 days.", staleText);
        Assert.Equal(("Current", FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(15))), (redated.Value!.Status, redated.Value.RecheckAfter));
        Assert.DoesNotContain("Stale because", redatedText);
        Assert.Contains("## FACT-002 The export is UTF-8\n> **Current** · Created 2026-08-01 · Updated 2026-08-01", redatedText);
    }

    [Fact]
    public async Task A_retired_or_unknown_fact_a_blank_reason_and_a_foreign_path_are_refused()
    {
        await WriteRegisterAsync(Register);
        await host.Host.PostJson(new CloseRegisterRecordRequest(FactsPath, "FACT-002", "retired", null, "Gone.", "the user"), $"{VaultApi}/register-records/close").Receive<ClosedRegisterRecord>();
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();

        var retired = await facts.MarkStaleAsync(PowerLoomHost.Vault, FactsPath, "FACT-002", "Not true.", CancellationToken.None);
        var unknown = await facts.RedateAsync(PowerLoomHost.Vault, FactsPath, "FACT-099", null, CancellationToken.None);
        var blank = await facts.MarkStaleAsync(PowerLoomHost.Vault, FactsPath, "FACT-001", "  ", CancellationToken.None);
        var outside = await facts.MarkStaleAsync(PowerLoomHost.Vault, "../x/x-facts.md", "FACT-001", "No.", CancellationToken.None);
        var otherNote = await facts.RedateAsync(PowerLoomHost.Vault, $"{Project}/{Project}-known-issues.md", "KI-001", null, CancellationToken.None);
        var badPeriod = await facts.RedateAsync(PowerLoomHost.Vault, FactsPath, "FACT-001", 99999, CancellationToken.None);

        Assert.All(new[] { retired, unknown, blank, outside, otherNote, badPeriod }, outcome => Assert.False(outcome.Ok));
        Assert.Equal([404, 404, 400, 400, 404, 400], new[] { retired, unknown, blank, outside, otherNote, badPeriod }.Select(outcome => outcome.Problem!.Status));
    }

    [Fact]
    public async Task A_fact_edit_keeps_a_CRLF_note_in_CRLF_and_leaves_no_lock_behind()
    {
        await WriteRegisterAsync(Register.Replace("\n", "\r\n"));
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FactRegister>().MarkStaleAsync(PowerLoomHost.Vault, FactsPath, "FACT-002", "Now UTF-16.", CancellationToken.None);
        var text = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));

        Assert.All(text.Split('\n').SkipLast(1), line => Assert.EndsWith("\r", line));
        Assert.Contains("**Stale because**: Now UTF-16.", text);
        using var exclusive = new FileStream(Path.Combine(host.VaultRoot, Project, $".{Project}-facts.md.lock"), FileMode.Open, FileAccess.ReadWrite, FileShare.None);
    }

    [Fact]
    public async Task The_vault_review_calls_the_API_to_mark_a_fact_stale_or_re_date_it_and_a_wrong_fact_or_vault_is_refused()
    {
        await WriteRegisterAsync(Register);

        var stale = await host.Host.PostJson(new MarkFactStaleRequest(FactsPath, "FACT-001", "The archiver keeps orders 60 days."), $"{VaultApi}/facts/stale").Receive<ChangedFact>();
        var redated = await host.Host.PostJson(new RedateFactRequest(FactsPath, "FACT-001", 20), $"{VaultApi}/facts/redate").Receive<ChangedFact>();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        await ShouldFailPostAsync($"{VaultApi}/facts/stale", new MarkFactStaleRequest(FactsPath, "FACT-099", "x"), HttpStatusCode.NotFound);
        await ShouldFailPostAsync($"{VaultApi}/facts/redate", new RedateFactRequest(FactsPath, "FACT-001", 0), HttpStatusCode.BadRequest);
        await ShouldFailPostAsync("/api/vaults/no-such-vault/facts/stale", new MarkFactStaleRequest(FactsPath, "FACT-001", "x"), HttpStatusCode.NotFound);

        Assert.Equal(("Stale", "2026-11-30"), (stale!.Status, stale.RecheckAfter));
        Assert.Equal(("Current", FactRecheckDates.Format(today.AddDays(20))), (redated!.Status, redated.RecheckAfter));
    }

    [Theory]
    [InlineData("Two\nlines", null, null)]
    [InlineData("# A heading", null, null)]
    [InlineData("A claim", "two\nlines", null)]
    [InlineData("A claim", null, 4000)]
    public async Task A_fact_a_chat_adds_has_the_same_shape_as_a_proposal(string claim, string? checkedIn, int? days)
    {
        var before = Capture.Added.Count;

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(new AddRegisterRecordRequest(Project, "facts", claim, "", null, null, null, checkedIn, days)).ToUrl($"{VaultApi}/register-records");
            scenario.StatusCodeShouldBe(HttpStatusCode.BadRequest);
        });

        Assert.Equal(before, Capture.Added.Count);
    }

    [Fact]
    public async Task A_fact_a_chat_adds_carries_the_day_it_is_recorded_with_the_re_check_day()
    {
        var claim = $"Claim {Guid.NewGuid():N}";

        await host.Host.PostJson(new AddRegisterRecordRequest(Project, "facts", claim, "", null, null, null, null, 7), $"{VaultApi}/register-records").Receive<AddedRegisterRecord>();
        var record = Capture.Added.Single(entry => entry.Record.Title == claim).Record;

        Assert.Equal(FactRecheckDates.Format(DateOnly.ParseExact(record.Date!, "yyyy-MM-dd").AddDays(7)), record.RecheckAfter);
    }

    private async Task ShouldFailPostAsync(string url, object body, HttpStatusCode status)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(body).ToUrl(url);
            scenario.StatusCodeShouldBe(status);
        });
    }

    private async Task WriteRegisterAsync(string text, string path = FactsPath)
    {
        var file = Path.Combine(host.VaultRoot, path);

        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await File.WriteAllTextAsync(file, text);
    }

    private async Task ShouldFailAsync(CloseRegisterRecordRequest request, HttpStatusCode status = HttpStatusCode.BadRequest)
    {
        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"{VaultApi}/register-records/close");
            scenario.StatusCodeShouldBe(status);
        });
    }
}
