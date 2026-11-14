using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Docs.Facts.Models;
using PowerLoom.Infrastructure.VaultScan.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// The finding that comes with a Stale fact, in the short finding template (text, impact, suggested action, evidence), linked to the fact by
// `data.fact = { path, id }`. It is raised in the same call as the register edit (FactRegister.MarkStaleAsync), once per fact: a fact that
// already has an open finding keeps it.
public sealed class StaleFactFindings(PowerLoomDbContext db)
{
    private const string Prefix = "F";
    private const int TextMax = 300;
    private const int ReasonMax = TextMax - 60;
    private const int EvidenceEntriesMax = 8;
    private const int EvidenceEntryMax = 200;
    private const int TitleMax = 120;

    public static string? ShapeProblem(MarkFactStaleRequest request) =>
        ReasonProblem(request.Reason) ?? PartProblem("finding.impact", request.Finding.Impact) ?? PartProblem("finding.suggestedAction", request.Finding.SuggestedAction) ?? EvidenceProblem(request.Finding.Evidence ?? []);

    public async Task<string?> ContextProblemAsync(string vault, MarkFactStaleRequest request, CancellationToken cancellation)
    {
        if (request.TaskId is not null && !await db.LocalItems.AsNoTracking().AnyAsync(item => item.Id == request.TaskId && item.Vault == vault, cancellation))
            return "taskId is not an item of this vault.";

        return await FactRuns.ProblemAsync(db, vault, request.RunId, cancellation);
    }

    // Runs inside the transaction that holds the register edit: the finding and the Stale status stand together or not at all.
    public async Task RaiseAsync(string vault, MarkFactStaleRequest request, MaintenanceRecord fact, CancellationToken cancellation)
    {
        await LockFactAsync(vault, request, cancellation);

        if (await OpenFindingAsync(vault, request, cancellation) is not null)
            return;

        db.LocalItems.Add(new LocalItem
        {
            Id = await ItemIds.NextGlobalAsync(db, Prefix, cancellation),
            Kind = ItemKinds.Finding,
            PbiId = await PbiOfAsync(request.TaskId, cancellation),
            ParentId = request.TaskId,
            Vault = vault,
            Title = TitleOf(request, fact),
            Status = ItemStatus.Open,
            Assignee = HumanTasks.Assignee,
            Body = TextOf(request),
            Data = DataOf(request).ToJsonString(),
            CreatedByRun = request.RunId,
            HeldBy = "[]",
        });

        await db.SaveChangesAsync(cancellation);
    }

    private static string? ReasonProblem(string reason) =>
        !string.IsNullOrWhiteSpace(reason) && FactShape.IsOneLine(reason, ReasonMax) ? null : $"reason is one line (at most {ReasonMax} characters) saying why the fact no longer holds.";

    private static string? PartProblem(string name, string text) =>
        !string.IsNullOrWhiteSpace(text) && text.Length <= TextMax ? null : $"{name} is 1-2 sentences, at most {TextMax} characters.";

    // The fact's own reference is added, so the request leaves one entry free.
    private static string? EvidenceProblem(string[] evidence)
    {
        if (evidence.Length > EvidenceEntriesMax - 1)
            return $"finding.evidence has at most {EvidenceEntriesMax - 1} entries (the fact's own reference is added).";

        return evidence.Any(entry => string.IsNullOrWhiteSpace(entry) || entry.Length > EvidenceEntryMax) ? $"finding.evidence entries are 1-{EvidenceEntryMax} characters." : null;
    }

    private Task LockFactAsync(string vault, MarkFactStaleRequest request, CancellationToken cancellation)
    {
        var key = $"fact-finding:{vault}:{request.Path}:{request.Id}";

        return db.Database.ExecuteSqlInterpolatedAsync($"select pg_advisory_xact_lock(hashtextextended({key}, 0))", cancellation);
    }

    private Task<string?> OpenFindingAsync(string vault, MarkFactStaleRequest request, CancellationToken cancellation) =>
        db.Database.SqlQuery<string>($"select id as \"Value\" from local_item where vault = {vault} and kind = 'finding' and status = 'open' and data->'fact'->>'path' = {request.Path} and data->'fact'->>'id' = {request.Id}")
            .FirstOrDefaultAsync(cancellation);

    private async Task<int?> PbiOfAsync(string? taskId, CancellationToken cancellation) =>
        taskId is null ? null : await db.LocalItems.AsNoTracking().Where(item => item.Id == taskId).Select(item => item.PbiId).SingleOrDefaultAsync(cancellation);

    private static string TextOf(MarkFactStaleRequest request) => $"{request.Id} no longer holds: {request.Reason}";

    private static string TitleOf(MarkFactStaleRequest request, MaintenanceRecord fact)
    {
        var title = $"{request.Id} no longer holds: {fact.Title}";

        return title[..Math.Min(title.Length, TitleMax)];
    }

    // The same data a finding the agent raises itself carries, so the user's Submit to the register treats it alike.
    private static JsonObject DataOf(MarkFactStaleRequest request) => new()
    {
        ["type"] = "question",
        ["project"] = request.Path.Split('/')[0],
        ["impact"] = request.Finding.Impact,
        ["action"] = request.Finding.SuggestedAction,
        ["evidence"] = new JsonArray(EvidenceOf(request).Select(entry => (JsonNode?)entry).ToArray()),
        ["default"] = new JsonArray(),
        ["options"] = new JsonArray(),
        ["fact"] = new JsonObject { ["path"] = request.Path, ["id"] = request.Id },
    };

    private static IEnumerable<string> EvidenceOf(MarkFactStaleRequest request)
    {
        var own = $"{request.Path}#{request.Id}";

        return (request.Finding.Evidence ?? []).Where(entry => entry != own).Prepend(own);
    }
}
