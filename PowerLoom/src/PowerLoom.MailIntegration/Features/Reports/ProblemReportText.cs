using System.Globalization;
using System.Text.Json;
using PowerLoom.MailIntegration.Features.Reports.Models;

namespace PowerLoom.MailIntegration.Features.Reports;

// The mail's plain-text body, for people: the report's fields, then what its diagnostics hold.
public static class ProblemReportText
{
    private const int MaxValueLength = 200;
    private const string Nothing = "None.";

    public static string Render(ProblemReportDocument document)
    {
        var report = document.Report;
        string[] sections =
        [
            FactsOf(document),
            Section("What I did", report.WhatIDid),
            Section("Expected", report.Expected),
            Section("Actual", report.Actual),
            Section("Steps", StepsOf(report.Steps)),
            Section("Workaround", string.IsNullOrWhiteSpace(report.Workaround) ? Nothing : report.Workaround),
            Section($"Diagnostics (all of it is in {ProblemReportMail.JsonFileName})", DiagnosticsOf(report.Diagnostics)),
        ];

        return string.Join("\n\n", sections) + "\n";
    }

    private static string FactsOf(ProblemReportDocument document)
    {
        var report = document.Report;
        string[] facts =
        [
            $"Report: {ProblemReportMail.ReferenceOf(document.ReportId)}",
            $"Title: {report.Title}",
            $"Kind: {ExactChoiceConverter<ProblemKind>.NameOf(report.Kind)}",
            $"Severity: {ExactChoiceConverter<ProblemSeverity>.NameOf(report.Severity)}",
            $"Frequency: {ExactChoiceConverter<ProblemFrequency>.NameOf(report.Frequency)}",
            $"Component: {report.Component}",
            $"Vault: {report.Vault}",
            $"Reported by: {report.Actor}",
            string.Create(CultureInfo.InvariantCulture, $"Build: {document.Build.Migration}, built {document.Build.BuiltAt:yyyy-MM-dd HH:mm} UTC"),
        ];

        return string.Join("\n", facts);
    }

    private static string Section(string heading, string body) => $"{heading}\n{body}";

    private static string StepsOf(IReadOnlyList<string> steps)
    {
        return steps.Count == 0 ? Nothing : string.Join("\n", steps.Select((step, index) => $"{index + 1}. {step}"));
    }

    private static string DiagnosticsOf(JsonElement diagnostics)
    {
        var lines = diagnostics.EnumerateObject().Select(entry => $"- {entry.Name}: {SummaryOf(entry.Value)}").ToList();

        return lines.Count == 0 ? Nothing : string.Join("\n", lines);
    }

    private static string SummaryOf(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.Array => $"{value.GetArrayLength()} item(s)",
        JsonValueKind.Object => Shortened(string.Join(", ", value.EnumerateObject().Select(property => property.Name))),
        _ => Shortened(value.ToString()),
    };

    private static string Shortened(string value)
    {
        var line = value.ReplaceLineEndings(" ");

        return line.Length <= MaxValueLength ? line : line[..MaxValueLength] + "…";
    }
}
