using System.Text.Json;

namespace PowerLoom.MailIntegration.Features.Inbox.Review.Models;

// The fields of a received report.json, the choices spelled as in the report and the diagnostics as stored.
public sealed record ReceivedReportFields(
    string Vault,
    string Actor,
    string Title,
    string Kind,
    string Component,
    string Severity,
    string Frequency,
    string WhatIDid,
    string Expected,
    string Actual,
    IReadOnlyList<string> Steps,
    string? Workaround,
    JsonElement Diagnostics,
    string BuildMigration,
    DateTime BuiltAt);
