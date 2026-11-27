using System.Text.Json;

namespace PowerLoom.MailIntegration.Features.Reports.Models;

// What the chat reports. Every field but the workaround must be there (ProblemReportJson refuses anything else).
public sealed record ProblemReportContent(
    string Vault,
    string Actor,
    string Title,
    ProblemKind Kind,
    string Component,
    ProblemSeverity Severity,
    string WhatIDid,
    string Expected,
    string Actual,
    IReadOnlyList<string> Steps,
    ProblemFrequency Frequency,
    JsonElement Diagnostics,
    string? Workaround = null);
