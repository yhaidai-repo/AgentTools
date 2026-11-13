using System.Text.RegularExpressions;
using PowerLoom.Infrastructure.VaultScan.Models;

namespace PowerLoom.Features.Docs.Facts;

// The two changes the vault review makes to a fact in place (the same edits as @powerloom/vault's markFactStale and
// redateFact): Stale with the reason it no longer holds, and a new `Re-check after` date for a fact that still holds.
// Each returns the whole note; the record's id, claim and Created date never change.
public static partial class FactRecordEdits
{
    public const string CurrentStatus = "Current";
    public const string StaleStatus = "Stale";

    private const string CheckedInLabel = "**Checked in**";

    public static string MarkStale(string noteText, MaintenanceRecord record, string reason, DateOnly today)
    {
        var eol = EolOf(noteText);
        var lines = LinesWithoutStaleReason(record, eol);
        var metadata = MetadataIndex(lines);

        lines[metadata] = WithUpdated(WithStatus(lines[metadata], StaleStatus), today);
        InsertAfterLabels(lines, metadata, $"**Stale because**: {OneLine(reason)}");

        return ReplaceRecord(noteText, record, string.Join(eol, lines));
    }

    public static string Redate(string noteText, MaintenanceRecord record, DateOnly recheckAfter, DateOnly today)
    {
        var eol = EolOf(noteText);
        var lines = LinesWithoutStaleReason(record, eol);
        var metadata = MetadataIndex(lines);

        lines[metadata] = WithRecheck(WithUpdated(WithStatus(lines[metadata], CurrentStatus), today), recheckAfter);

        return ReplaceRecord(noteText, record, string.Join(eol, lines));
    }

    // The record's lines without its old stale reason, and without the blank lines that reason leaves at the end.
    private static List<string> LinesWithoutStaleReason(MaintenanceRecord record, string eol)
    {
        var lines = record.Text.Split(eol).Where(line => !StaleReason().IsMatch(line)).ToList();

        while (lines.Count > 0 && lines[^1].Length == 0)
            lines.RemoveAt(lines.Count - 1);

        return lines;
    }

    // The line right under the heading; the writer always makes one, so a record without it is a guard, not a case.
    private static int MetadataIndex(List<string> lines)
    {
        var index = lines.FindIndex(line => MetadataLine().IsMatch(line));

        return index >= 0 ? index : throw new InvalidOperationException("A fact has a metadata line under its heading.");
    }

    private static string WithStatus(string metadata, string status) => MetadataLine().Replace(metadata, $"> **{status}**", 1);

    private static string WithUpdated(string metadata, DateOnly today) => UpdatedDate().Replace(metadata, $"Updated {FactRecheckDates.Format(today)}", 1);

    private static string WithRecheck(string metadata, DateOnly recheckAfter)
    {
        var text = $"Re-check after {FactRecheckDates.Format(recheckAfter)}";

        return RecheckDate().IsMatch(metadata) ? RecheckDate().Replace(metadata, text, 1) : $"{metadata} · {text}";
    }

    // Under the Checked in line when there is one, else right under the metadata line with a blank line between.
    private static void InsertAfterLabels(List<string> lines, int metadata, string line)
    {
        var checkedIn = lines.FindLastIndex(candidate => candidate.StartsWith(CheckedInLabel, StringComparison.Ordinal));

        if (checkedIn >= 0)
        {
            lines.Insert(checkedIn + 1, line);

            return;
        }

        lines.InsertRange(metadata + 1, ["", line]);
    }

    private static string ReplaceRecord(string noteText, MaintenanceRecord record, string edited)
    {
        var index = noteText.IndexOf(record.Text, StringComparison.Ordinal);

        return string.Concat(noteText.AsSpan(0, index), edited, noteText.AsSpan(index + record.Text.Length));
    }

    private static string EolOf(string noteText) => noteText.Contains("\r\n") ? "\r\n" : "\n";

    private static string OneLine(string text) => string.Join(" ", text.Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));

    [GeneratedRegex(@"^> \*\*\w+\*\*")]
    private static partial Regex MetadataLine();

    [GeneratedRegex(@"Updated:? \d{4}-\d{2}-\d{2}")]
    private static partial Regex UpdatedDate();

    [GeneratedRegex(@"Re-check after \d{4}-\d{2}-\d{2}")]
    private static partial Regex RecheckDate();

    [GeneratedRegex(@"^\*\*Stale because\*\*:")]
    private static partial Regex StaleReason();
}
