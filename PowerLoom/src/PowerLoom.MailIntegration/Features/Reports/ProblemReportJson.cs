using System.Text.Json;
using System.Text.Json.Serialization;
using PowerLoom.MailIntegration.Features.Reports.Models;

namespace PowerLoom.MailIntegration.Features.Reports;

// How a report is read and written: camelCase names, kebab-case choices, and nothing a chat could smuggle past the
// record (unknown or repeated fields, missing or null values, numbers for choices).
public static class ProblemReportJson
{
    public static JsonSerializerOptions Options { get; } = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = false,
        NumberHandling = JsonNumberHandling.Strict,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        AllowDuplicateProperties = false,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        Converters = { new ExactChoiceConverter<ProblemKind>(), new ExactChoiceConverter<ProblemSeverity>(), new ExactChoiceConverter<ProblemFrequency>() },
    };
}
