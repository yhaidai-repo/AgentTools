using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

// A fact proposal is vault upkeep (the question FactProposalItem asks): it needs the person's answer, but it holds no task and keeps no
// flow execution running (user, 2026-12-07). The TypeScript side tests the same data (packages/core factProposals).
public static class FactProposalItems
{
    public static IQueryable<LocalItem> WithoutFactProposals(this IQueryable<LocalItem> items)
    {
        return items.Where(item => !(item.Kind == ItemKinds.Question && item.Data != null && EF.Functions.JsonExists(item.Data, ItemData.FactProposalKey)));
    }
}
