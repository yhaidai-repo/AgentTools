using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.MailIntegration.Features.Sync.Models;
using PowerLoom.Persistence;

namespace PowerLoom.MailIntegration.Features.Sync;

// The vault's flows that start on a new mail: those with the New mail trigger and a filter. One query per run, whatever the number of mails.
// A flow whose stored filter can't be read is left out and logged: it must not stop the vault's mail sync.
public sealed class MailTriggerFlows(PowerLoomDbContext db, ILogger<MailTriggerFlows> logger)
{
    public async Task<List<MailTriggerFlow>> OfVaultAsync(string vault, CancellationToken cancellation)
    {
        var rows = await db.Flows.AsNoTracking().Where(flow => flow.Vault == vault && flow.Trigger == FlowTriggers.NewMail).OrderBy(flow => flow.Id).Select(flow => new { flow.Id, flow.TriggerFilter }).ToListAsync(cancellation);
        var flows = new List<MailTriggerFlow>();

        foreach (var row in rows)
        {
            var filter = TryParse(row.Id, row.TriggerFilter);

            if (filter is not null)
                flows.Add(new MailTriggerFlow(row.Id, filter));
        }

        return flows;
    }

    // The flows whose filter the mail matches, in id order.
    public static List<MailTriggerFlow> Matching(IEnumerable<MailTriggerFlow> flows, string mailboxId, ParsedMail mail)
    {
        return flows.Where(flow => MailFilterMatcher.Matches(flow.Filter, mailboxId, mail.From, mail.Subject, mail.Dmarc)).ToList();
    }

    private MailTriggerFilter? TryParse(string flowId, string? stored)
    {
        try
        {
            return MailFilterJson.Parse(stored) ?? new MailTriggerFilter();
        }
        catch (System.Text.Json.JsonException error)
        {
            logger.LogWarning(error, "flow {Flow}: its New mail filter can't be read, so the flow is skipped until it is saved again", flowId);

            return null;
        }
    }
}
