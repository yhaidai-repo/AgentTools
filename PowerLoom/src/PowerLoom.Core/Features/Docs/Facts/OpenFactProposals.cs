using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Docs.Facts;

// The proposals of one project of a vault that still wait for the user, newest first and capped: what a new claim is compared with.
// The project is matched by the database (jsonb containment); the claims are compared in code.
public static class OpenFactProposals
{
    public const int Cap = 100;

    public static IQueryable<LocalItem> Of(PowerLoomDbContext db, string vault, string project)
    {
        var ofProject = new JsonObject { [ItemData.FactProposalKey] = new JsonObject { ["project"] = project } }.ToJsonString();

        return db.LocalItems
            .Where(item => item.Vault == vault && item.Kind == ItemKinds.Question && item.Status == ItemStatus.Open && EF.Functions.JsonContains(item.Data!, ofProject))
            .OrderByDescending(item => item.CreatedAt)
            .Take(Cap);
    }
}
