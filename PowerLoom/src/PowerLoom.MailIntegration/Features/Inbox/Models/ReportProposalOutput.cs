using System.Text.Json;

namespace PowerLoom.MailIntegration.Features.Inbox.Models;

// What a Report desk run commits for its received report: the proposed record and the draft reply.
public sealed record ReportProposalOutput(Guid ReportId, string TaskId, JsonElement Proposal, string Reply);
