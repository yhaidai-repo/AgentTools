using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Agents.RunOutputs;
using PowerLoom.Features.Agents.RunOutputs.Models;
using PowerLoom.MailIntegration.Features.Inbox.Models;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.MailIntegration.Features.Inbox;

// The Report desk's run output: its proposal and draft reply go onto the received report for the author to approve. Only a
// report still waiting for one takes it (the author may have approved or dismissed it meanwhile), and only through the report's
// own task, so another task naming the report can't replace what is on it; otherwise the output changes nothing.
public sealed class ReportProposalOutputHandler : IRunOutputHandler
{
    public const string OutputKind = "report-proposal";

    public string Kind => OutputKind;

    public async Task<Outcome<AppliedOutput>> ApplyAsync(OutputContext context, JsonElement payload, CancellationToken cancellation)
    {
        var read = OutputPayloads.Read<ReportProposalOutput>(payload, Kind);

        if (!read.Ok)
            return Outcome<AppliedOutput>.Failure(read.Problem);

        var output = read.Value;
        var proposal = output.Proposal.GetRawText();
        var changed = await context.Db.Set<ReceivedProblemReport>()
            .Where(report => report.Id == output.ReportId && report.TaskId == output.TaskId && report.Status == ReceivedProblemReport.ReceivedStatus)
            .ExecuteUpdateAsync(set => set
                .SetProperty(report => report.Proposal, proposal)
                .SetProperty(report => report.ReplyText, output.Reply)
                .SetProperty(report => report.Status, ReceivedProblemReport.ProposedStatus), cancellation);

        return Outcome<AppliedOutput>.Success(changed == 0 ? AppliedOutput.Of(null) : AppliedOutput.Of(null, $"Proposal for problem report {output.ReportId}"));
    }
}
