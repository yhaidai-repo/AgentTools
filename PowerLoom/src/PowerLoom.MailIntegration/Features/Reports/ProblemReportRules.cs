using System.Text;
using System.Text.Json;
using PowerLoom.Contracts;
using PowerLoom.MailIntegration.Features.Reports.Models;

namespace PowerLoom.MailIntegration.Features.Reports;

// Turns the report a chat posted into its content, or says what is wrong with it.
public static class ProblemReportRules
{
    public static Outcome<ProblemReportContent> ContentOf(string? json)
    {
        var parsed = Parse(json);

        if (!parsed.Ok)
            return parsed;

        var problem = ProblemOf(parsed.Value);

        return problem is null ? parsed : Refused(problem);
    }

    private static Outcome<ProblemReportContent> Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
            return Refused("The report field is missing: post the report's JSON as the form field `report`.");

        try
        {
            var content = JsonSerializer.Deserialize<ProblemReportContent>(json, ProblemReportJson.Options);

            return content is null ? Refused("The report must be a JSON object.") : Outcome<ProblemReportContent>.Success(content);
        }
        catch (JsonException error)
        {
            return Refused($"The report isn't valid: {error.Message}");
        }
    }

    private static string? ProblemOf(ProblemReportContent report)
    {
        return LineProblem("vault", report.Vault, ProblemReportLimits.MaxNameLength)
            ?? LineProblem("actor", report.Actor, ProblemReportLimits.MaxNameLength)
            ?? LineProblem("title", report.Title, ProblemReportLimits.MaxTitleLength)
            ?? LineProblem("component", report.Component, ProblemReportLimits.MaxComponentLength)
            ?? TextProblem("whatIDid", report.WhatIDid, ProblemReportLimits.MaxTextLength)
            ?? TextProblem("expected", report.Expected, ProblemReportLimits.MaxTextLength)
            ?? TextProblem("actual", report.Actual, ProblemReportLimits.MaxTextLength)
            ?? StepsProblem(report.Steps)
            ?? SizeProblem("workaround", report.Workaround ?? "", ProblemReportLimits.MaxWorkaroundLength)
            ?? DiagnosticsProblem(report.Diagnostics);
    }

    // The title becomes part of the mail's subject: no line breaks or other control characters.
    private static string? LineProblem(string field, string value, int maxLength)
    {
        return TextProblem(field, value, maxLength) ?? (value.Any(char.IsControl) ? $"{field} must be a single line." : null);
    }

    private static string? TextProblem(string field, string? value, int maxLength)
    {
        return string.IsNullOrWhiteSpace(value) ? $"{field} is required." : SizeProblem(field, value, maxLength);
    }

    private static string? SizeProblem(string field, string value, int maxLength)
    {
        if (value.Length > maxLength)
            return $"{field} is longer than {maxLength} characters.";

        return value.Contains('\0') ? $"{field} holds a NUL character." : null;
    }

    private static string? StepsProblem(IReadOnlyList<string> steps)
    {
        if (steps.Count > ProblemReportLimits.MaxSteps)
            return $"At most {ProblemReportLimits.MaxSteps} steps; this report has {steps.Count}.";

        return steps.Select((step, index) => TextProblem($"steps[{index}]", step, ProblemReportLimits.MaxStepLength)).FirstOrDefault(problem => problem is not null);
    }

    private static string? DiagnosticsProblem(JsonElement diagnostics)
    {
        if (diagnostics.ValueKind != JsonValueKind.Object)
            return "diagnostics must be a JSON object.";

        if (Encoding.UTF8.GetByteCount(diagnostics.GetRawText()) > ProblemReportLimits.MaxDiagnosticsBytes)
            return $"diagnostics is larger than {ProblemReportLimits.MaxDiagnosticsBytes / 1024} KB.";

        return StorableJson.IsStorable(diagnostics) ? null : "diagnostics holds a value that can't be stored: a NUL character, a broken surrogate pair or a number out of range.";
    }

    private static Outcome<ProblemReportContent> Refused(string detail) => Outcome<ProblemReportContent>.Failure(Problem.Invalid(detail));
}
