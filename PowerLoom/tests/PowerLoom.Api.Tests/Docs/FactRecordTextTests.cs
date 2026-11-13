using System.Text.RegularExpressions;
using PowerLoom.Features.Docs.Facts;
using PowerLoom.Infrastructure.VaultScan;

namespace PowerLoom.Api.Tests.Docs;

// The fact register's text: how its records are read (Current and Stale are live, Retired is closed) and the two in-place edits
// of the vault review. Notes come as the files do: LF or CRLF, with or without a byte order mark.
public sealed class FactRecordTextTests
{
    private const string FactsPath = "pos/pos-facts.md";

    private const string Register = "---\ntitle: Facts\n---\n# Facts\n\n"
        + "## FACT-001 Orders are archived after 30 days\n> **Current** · Created 2026-09-01 · Updated 2026-09-01 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n\n"
        + "## FACT-002 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-10-01 · Re-check after 2026-10-30\n\n**Stale because**: the export now writes UTF-16.\n\n"
        + "## [RESOLVED] FACT-003 Old claim\n> **Retired** · Created 2026-01-01 · Updated 2026-02-01 · Re-check after 2026-04-01\n\n**Decision** (the user in a chat, 2026-02-01): no longer true.\n";

    private static readonly DateOnly Today = new(2026, 11, 13);

    [Fact]
    public void Current_and_stale_facts_are_open_and_a_retired_one_is_closed()
    {
        var records = MaintenanceRecords.Of(FactsPath, Register);

        Assert.Equal(["FACT-001", "FACT-002", "FACT-003"], records.Select(record => record.Id));
        Assert.Equal([true, true, false], records.Select(record => record.IsOpen));
        Assert.All(records, record => Assert.Equal(MaintenanceRecords.Facts, record.Kind));
        Assert.Equal(["Current", "Stale", "Retired"], records.Select(record => record.Status));
    }

    [Fact]
    public void The_re_check_date_is_read_from_the_metadata_line()
    {
        var facts = RegisterRecords.Parse(Register);

        Assert.Equal(["2026-11-30", "2026-10-30", "2026-04-01"], facts.Select(fact => fact.RecheckAfter));
        Assert.Equal("Orders are archived after 30 days", facts[0].Title);
    }

    [Theory]
    [InlineData("pos/pos-facts.md", "facts")]
    [InlineData("pos/pos-known-issues.md", "issues")]
    [InlineData("pos/feature/pos-facts.md", null)]
    [InlineData("pos/other-facts.md", null)]
    public void Only_a_project_s_own_facts_note_is_the_facts_register(string path, string? kind) => Assert.Equal(kind, MaintenanceRecords.RegisterKindOf(path));

    [Theory]
    [InlineData("\n", false)]
    [InlineData("\r\n", false)]
    [InlineData("\r\n", true)]
    public void A_note_in_CRLF_or_with_a_byte_order_mark_reads_and_edits_like_any_other(string eol, bool bom)
    {
        var note = (bom ? "﻿" : "") + Register.Replace("\n", eol);
        var record = MaintenanceRecords.Of(FactsPath, note).Single(candidate => candidate.Id == "FACT-001");

        var stale = FactRecordEdits.MarkStale(note, record, "The archiver now keeps orders 60 days.", Today);

        Assert.Equal(note.Split("\n").Length + 1, stale.Split("\n").Length);
        Assert.All(stale.Split('\n').SkipLast(1), line => Assert.Equal(eol == "\r\n", line.EndsWith('\r')));
        Assert.StartsWith(bom ? "﻿---" : "---", stale);
        Assert.Equal(["Stale", "Stale", "Retired"], MaintenanceRecords.Of(FactsPath, stale).Select(candidate => candidate.Status));
    }

    [Theory]
    [InlineData("Shop/Shop-Facts.md", "facts")]
    [InlineData("SHOP/shop-KNOWN-ISSUES.md", "issues")]
    [InlineData("Shop/Shop-Open-Questions.md", "questions")]
    [InlineData("WWW-Log.md", "www")]
    [InlineData("Shop/Feature/Shop-Facts.md", null)]
    public void A_register_is_the_register_in_any_case_for_a_disk_that_ignores_it(string path, string? kind) => Assert.Equal(kind, MaintenanceRecords.RegisterKindOf(path));

    [Theory]
    [InlineData("shop/shop-facts.md", false)]
    [InlineData("Shop/Shop-Facts.md", false)]
    [InlineData("shop/shop-known-issues.md", true)]
    [InlineData("shop/feature/shop-facts.md", true)]
    [InlineData("index.md", false)]
    [InlineData("Draft/shop-topic.md", false)]
    public void The_review_may_not_change_the_links_of_a_facts_register(string path, bool editable) => Assert.Equal(editable, ProtectedNotes.IsLinkEditable(path));

    [Fact]
    public void A_register_is_protected_from_the_review_in_any_case() => Assert.True(ProtectedNotes.IsProtectedNote("Shop/Shop-Facts.md"));

    [Fact]
    public void Marking_a_fact_stale_gives_the_reason_under_its_checked_in_line_and_touches_no_other_record()
    {
        var record = MaintenanceRecords.Of(FactsPath, Register).Single(candidate => candidate.Id == "FACT-001");

        var stale = FactRecordEdits.MarkStale(Register, record, "The archiver now\nkeeps orders 60 days.", Today);

        Assert.Contains("## FACT-001 Orders are archived after 30 days\n> **Stale** · Created 2026-09-01 · Updated 2026-11-13 · Re-check after 2026-11-30\n\n**Checked in**: OrderArchiver.Run\n**Stale because**: The archiver now keeps orders 60 days.\n", stale);
        Assert.Contains("## FACT-002 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-10-01", stale);
    }

    [Fact]
    public void A_fact_without_a_checked_in_line_gets_the_reason_right_under_its_metadata_line()
    {
        var record = MaintenanceRecords.Of(FactsPath, Register).Single(candidate => candidate.Id == "FACT-002");

        var stale = FactRecordEdits.MarkStale(Register, record, "Still UTF-16.", Today);
        var again = FactRecordEdits.MarkStale(stale, MaintenanceRecords.Of(FactsPath, stale).Single(candidate => candidate.Id == "FACT-002"), "Still UTF-16.", Today);

        Assert.Contains("## FACT-002 The export is UTF-8\n> **Stale** · Created 2026-08-01 · Updated 2026-11-13 · Re-check after 2026-10-30\n\n**Stale because**: Still UTF-16.\n", stale);
        Assert.Single(Regex.Matches(again, @"\*\*Stale because\*\*:"));
    }

    [Fact]
    public void A_fact_that_still_holds_gets_a_new_date_is_current_again_and_loses_its_stale_reason()
    {
        var record = MaintenanceRecords.Of(FactsPath, Register).Single(candidate => candidate.Id == "FACT-002");

        var redated = FactRecordEdits.Redate(Register, record, new DateOnly(2027, 2, 11), Today);

        Assert.Contains("## FACT-002 The export is UTF-8\n> **Current** · Created 2026-08-01 · Updated 2026-11-13 · Re-check after 2027-02-11\n", redated);
        Assert.DoesNotContain("the export now writes UTF-16", redated);
        Assert.Contains("**Stale because**", Register);
        Assert.Equal(["Current", "Current", "Retired"], MaintenanceRecords.Of(FactsPath, redated).Select(candidate => candidate.Status));
    }

    [Fact]
    public void A_fact_whose_line_has_no_date_gets_one_appended()
    {
        var note = "# Facts\n\n## FACT-001 Claim\n> **Current** · Created 2026-09-01 · Updated 2026-09-01\n";
        var record = MaintenanceRecords.Of(FactsPath, note).Single();

        var redated = FactRecordEdits.Redate(note, record, new DateOnly(2027, 2, 11), Today);

        Assert.Contains("> **Current** · Created 2026-09-01 · Updated 2026-11-13 · Re-check after 2027-02-11", redated);
    }
}
