using System.Text.Json;
using PowerLoom.MailIntegration.Features.Inbox.Review.Models;

namespace PowerLoom.MailIntegration.Features.Inbox.Review;

// Reads the proposal the report desk agent left on a report. It is another program's output: one that can't be read
// counts as none, so the report can still be opened and decided.
public static class ReportProposalJson
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static ReportProposal? Read(string? json)
    {
        var proposal = json is null ? null : Deserialize(json);

        return proposal is not null && ReportRecordTypes.All.Contains(proposal.Type) ? proposal : null;
    }

    private static ReportProposal? Deserialize(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<ReportProposal>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
