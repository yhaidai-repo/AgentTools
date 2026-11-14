using System.Net;
using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Features.Docs.Records.Models;
using PowerLoom.Infrastructure.Vaults;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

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

        var stale = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-001", "The archiver now keeps orders 60 days."), CancellationToken.None);
        var staleText = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));
        var redated = await facts.RedateAsync(PowerLoomHost.Vault, new RedateFactRequest(FactsPath, "FACT-001", 15), CancellationToken.None);
        var redatedText = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));
        var today = FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow));

        Assert.Equal(("Stale", "2026-11-30"), (stale.Value!.Status, stale.Value.RecheckAfter));
        Assert.Contains($"> **Stale** · Created 2026-09-01 · Updated {today} · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n**Stale because**: The archiver now keeps orders 60 days.", staleText);
        Assert.Equal(("Current", FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(15))), (redated.Value!.Status, redated.Value.RecheckAfter));
        Assert.DoesNotContain("Stale because", redatedText);
        Assert.Contains("## FACT-002 The export is UTF-8\n> **Current** · Created 2026-08-01 · Updated 2026-08-01", redatedText);
    }

    [Fact]
    public async Task Marking_a_fact_stale_raises_its_finding_in_the_short_template_linked_to_the_fact_once()
    {
        var id = await WriteSingleFactAsync();
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();

        var first = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "The export now writes UTF-16."), CancellationToken.None);
        var again = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "The export writes UTF-16 since v3."), CancellationToken.None);
        var finding = Assert.Single(await FindingsOfAsync(id));
        var data = JsonDocument.Parse(finding.Data!).RootElement;

        Assert.True(first.Ok);
        Assert.True(again.Ok);
        Assert.Equal(($"{id} no longer holds: The export now writes UTF-16.", ItemStatus.Open, "human", "finding"), (finding.Body, finding.Status, finding.Assignee, finding.Kind));
        Assert.StartsWith($"{id} no longer holds: Claim of {id}", finding.Title);
        Assert.Equal(("question", Project, "Agents trust a wrong claim.", "Correct the claim or retire the fact."), (data.GetProperty("type").GetString(), data.GetProperty("project").GetString(), data.GetProperty("impact").GetString(), data.GetProperty("action").GetString()));
        Assert.Equal([$"{FactsPath}#{id}", "factr/Archiver.cs"], data.GetProperty("evidence").EnumerateArray().Select(entry => entry.GetString()));
        Assert.Equal((FactsPath, id), (data.GetProperty("fact").GetProperty("path").GetString(), data.GetProperty("fact").GetProperty("id").GetString()));
    }

    [Fact]
    public async Task A_fact_another_run_already_changed_is_a_conflict_for_stale_and_for_re_date_and_changes_nothing()
    {
        var id = await WriteSingleFactAsync();
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();
        await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "Now different.", "Current"), CancellationToken.None);
        var staleText = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));

        var staleAgain = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "Different again.", "Current"), CancellationToken.None);
        var redate = await facts.RedateAsync(PowerLoomHost.Vault, new RedateFactRequest(FactsPath, id, 10, "Current"), CancellationToken.None);

        Assert.Equal([409, 409], new[] { staleAgain, redate }.Select(outcome => outcome.Problem!.Status));
        Assert.Equal(staleText, await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath)));
        Assert.Single(await FindingsOfAsync(id));
    }

    [Fact]
    public async Task A_stale_call_that_is_refused_leaves_no_finding_and_a_finding_over_the_limits_is_refused_before_anything_changes()
    {
        var id = await WriteSingleFactAsync();
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();

        var unknownRun = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "No.") with { RunId = 987654321 }, CancellationToken.None);
        var unknownTask = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "No.") with { TaskId = "TT-none" }, CancellationToken.None);
        var tooLong = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "No.") with { Finding = new StaleFactFinding(new string('x', 301), "Retire it.") }, CancellationToken.None);
        var tooMuchEvidence = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "No.") with { Finding = new StaleFactFinding("Wrong.", "Retire it.", Enumerable.Repeat("a", 8).ToArray()) }, CancellationToken.None);
        var missing = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-099", "No."), CancellationToken.None);

        Assert.Equal([400, 400, 400, 400, 404], new[] { unknownRun, unknownTask, tooLong, tooMuchEvidence, missing }.Select(outcome => outcome.Problem!.Status));
        Assert.Contains("**Current**", await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath)));
        Assert.Empty(await FindingsOfAsync(id));
        Assert.Empty(await FindingsOfAsync("FACT-099"));
    }

    [Fact]
    public async Task A_register_write_that_fails_rolls_the_finding_back_and_leaves_the_register_as_it_was()
    {
        var id = await WriteSingleFactAsync();
        var before = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));
        using var scope = host.Host.Services.CreateScope();
        var services = scope.ServiceProvider;
        var facts = new FactRegister(new FailingWriteVaultFiles(services.GetRequiredService<VaultRoots>()), services.GetRequiredService<FactRecheckDates>(), services.GetRequiredService<StaleFactFindings>(), services.GetRequiredService<PowerLoomDbContext>());

        await Assert.ThrowsAsync<IOException>(() => facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "Now different.", "Current"), CancellationToken.None));

        Assert.Empty(await FindingsOfAsync(id));
        Assert.Equal(before, await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath)));
    }

    [Fact]
    public async Task A_stale_fact_gets_a_finding_under_the_task_and_run_that_found_it()
    {
        var id = await WriteSingleFactAsync();
        var (runId, taskId) = await CreateReviewTaskAsync();
        using var scope = host.Host.Services.CreateScope();

        var stale = await scope.ServiceProvider.GetRequiredService<FactRegister>().MarkStaleAsync(PowerLoomHost.Vault, StaleRequest(id, "Now different.") with { RunId = runId, TaskId = taskId }, CancellationToken.None);
        var finding = Assert.Single(await FindingsOfAsync(id));

        Assert.True(stale.Ok);
        Assert.Equal((taskId, runId), (finding.ParentId, finding.CreatedByRun));
    }

    [Fact]
    public async Task A_re_date_without_a_period_takes_the_vault_s_saved_period()
    {
        var id = await WriteSingleFactAsync();
        using var scope = host.Host.Services.CreateScope();

        await host.Host.PutJson(new FactSettings { RecheckDays = 45 }, $"{VaultApi}/fact-settings").Receive<FactSettings>();

        try
        {
            var redated = await scope.ServiceProvider.GetRequiredService<FactRegister>().RedateAsync(PowerLoomHost.Vault, new RedateFactRequest(FactsPath, id, null, "Current"), CancellationToken.None);

            Assert.Equal(FactRecheckDates.Format(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(45)), redated.Value!.RecheckAfter);
        }
        finally
        {
            await host.Host.PutJson(new FactSettings(), $"{VaultApi}/fact-settings").Receive<FactSettings>();
        }
    }

    [Fact]
    public async Task A_fact_the_review_could_not_check_is_recorded_as_kept_and_the_register_is_left_alone()
    {
        var id = await WriteSingleFactAsync();
        var (runId, _) = await CreateReviewTaskAsync();
        var before = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));

        var recorded = await host.Host.PostJson(new UncheckFactRequest(FactsPath, id, "The source repo is not readable.", runId), $"{VaultApi}/facts/unchecked").Receive<UncheckedFact>();
        await ShouldFailPostAsync($"{VaultApi}/facts/unchecked", new UncheckFactRequest(FactsPath, "FACT-099", "x", runId), HttpStatusCode.NotFound);
        await ShouldFailPostAsync($"{VaultApi}/facts/unchecked", new UncheckFactRequest(FactsPath, id, "x", 987654321), HttpStatusCode.BadRequest);
        await ShouldFailPostAsync($"{VaultApi}/facts/unchecked", new UncheckFactRequest(FactsPath, id, "two\nlines", runId), HttpStatusCode.BadRequest);

        using var scope = host.Host.Services.CreateScope();
        var decision = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().VaultReviewDecisions.AsNoTracking().SingleAsync(row => row.RecordId == id);

        Assert.Equal(new UncheckedFact(FactsPath, id), recorded);
        Assert.Equal((PowerLoomHost.Vault, FactsPath, VaultReviewAction.Keep, runId), (decision.Vault, decision.Path, decision.Action, decision.RunId));
        Assert.Equal(before, await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath)));
    }

    [Fact]
    public async Task A_retired_or_unknown_fact_a_blank_reason_and_a_foreign_path_are_refused()
    {
        await WriteRegisterAsync(Register);
        await host.Host.PostJson(new CloseRegisterRecordRequest(FactsPath, "FACT-002", "retired", null, "Gone.", "the user"), $"{VaultApi}/register-records/close").Receive<ClosedRegisterRecord>();
        using var scope = host.Host.Services.CreateScope();
        var facts = scope.ServiceProvider.GetRequiredService<FactRegister>();

        var retired = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-002", "Not true."), CancellationToken.None);
        var unknown = await facts.RedateAsync(PowerLoomHost.Vault, new RedateFactRequest(FactsPath, "FACT-099"), CancellationToken.None);
        var blank = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-001", "  "), CancellationToken.None);
        var outside = await facts.MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-001", "No.") with { Path = "../x/x-facts.md" }, CancellationToken.None);
        var otherNote = await facts.RedateAsync(PowerLoomHost.Vault, new RedateFactRequest($"{Project}/{Project}-known-issues.md", "KI-001"), CancellationToken.None);
        var badPeriod = await facts.RedateAsync(PowerLoomHost.Vault, new RedateFactRequest(FactsPath, "FACT-001", 99999), CancellationToken.None);

        Assert.All(new[] { retired, unknown, blank, outside, otherNote, badPeriod }, outcome => Assert.False(outcome.Ok));
        Assert.Equal([404, 404, 400, 400, 404, 400], new[] { retired, unknown, blank, outside, otherNote, badPeriod }.Select(outcome => outcome.Problem!.Status));
    }

    [Fact]
    public async Task A_fact_edit_keeps_a_CRLF_note_in_CRLF_and_leaves_no_lock_behind()
    {
        await WriteRegisterAsync(Register.Replace("\n", "\r\n"));
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<FactRegister>().MarkStaleAsync(PowerLoomHost.Vault, StaleRequest("FACT-002", "Now UTF-16."), CancellationToken.None);
        var text = await File.ReadAllTextAsync(Path.Combine(host.VaultRoot, FactsPath));

        Assert.All(text.Split('\n').SkipLast(1), line => Assert.EndsWith("\r", line));
        Assert.Contains("**Stale because**: Now UTF-16.", text);
        using var exclusive = new FileStream(Path.Combine(host.VaultRoot, Project, $".{Project}-facts.md.lock"), FileMode.Open, FileAccess.ReadWrite, FileShare.None);
    }

    [Fact]
    public async Task The_vault_review_calls_the_API_to_mark_a_fact_stale_or_re_date_it_and_a_wrong_fact_or_vault_is_refused()
    {
        await WriteRegisterAsync(Register);

        var stale = await host.Host.PostJson(StaleRequest("FACT-001", "The archiver keeps orders 60 days."), $"{VaultApi}/facts/stale").Receive<ChangedFact>();
        var redated = await host.Host.PostJson(new RedateFactRequest(FactsPath, "FACT-001", 20), $"{VaultApi}/facts/redate").Receive<ChangedFact>();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        await ShouldFailPostAsync($"{VaultApi}/facts/stale", StaleRequest("FACT-099", "x"), HttpStatusCode.NotFound);
        await ShouldFailPostAsync($"{VaultApi}/facts/redate", new RedateFactRequest(FactsPath, "FACT-001", 0), HttpStatusCode.BadRequest);
        await ShouldFailPostAsync("/api/vaults/no-such-vault/facts/stale", StaleRequest("FACT-001", "x"), HttpStatusCode.NotFound);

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

    private static MarkFactStaleRequest StaleRequest(string id, string reason, string? expectedStatus = null) =>
        new(FactsPath, id, reason, new StaleFactFinding("Agents trust a wrong claim.", "Correct the claim or retire the fact.", ["factr/Archiver.cs"]), expectedStatus);

    // A register of one Current fact under an id no other test uses, so the findings of one test are not another's.
    private async Task<string> WriteSingleFactAsync()
    {
        var id = $"FACT-{Random.Shared.Next(1000, 99999)}";

        await WriteRegisterAsync($"# Facts\n\n## {id} Claim of {id}\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-10-01\n");

        return id;
    }

    private async Task<List<LocalItem>> FindingsOfAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();
        var findings = await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().Where(item => item.Kind == ItemKinds.Finding && item.Vault == PowerLoomHost.Vault).ToListAsync();

        return findings.Where(item => item.Data?.Contains($"\"{id}\"") == true).ToList();
    }

    private async Task<(long RunId, string TaskId)> CreateReviewTaskAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var taskId = $"TT-{Guid.NewGuid():N}"[..14];

        db.LocalItems.Add(new LocalItem { Id = taskId, Kind = "vault-review", Vault = PowerLoomHost.Vault, Title = "Vault review", Status = ItemStatus.Open, Assignee = "agent:vault-review", HeldBy = "[]" });
        await db.SaveChangesAsync();

        var run = new AgentRun { Stage = "vault-review", Outcome = RunOutcome.Running, ItemId = taskId };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return (run.Id, taskId);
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

// A vault whose register writes fail after the finding was saved, as a full disk or a locked note would.
file sealed class FailingWriteVaultFiles(VaultRoots roots) : VaultFiles(roots)
{
    public override Task WriteTextAsync(string vault, string relativePath, string text, CancellationToken cancellation) => throw new IOException("The register note cannot be written.");
}
