using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Features.Tasks.AccessRequests.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Features.Tasks.AccessRequests;

// A tool refused for access becomes one human task with the fix (user decision 2026-10-13), written at once, and the agent task
// gets the anchor `rerunAfter` so it runs again once the task is closed. One task per resource while it is open: a second refusal,
// in this run or a later one, reuses it, and a repeated call anchors the agent task once.
public static class AccessRequestWriter
{
    private const string Prefix = "HT";
    private const int TitleMax = 120;

    public static string LockKeyOf(string vault, string kind, string resource) => $"access-request:{vault}:{kind}:{resource}";

    public static async Task<Outcome<AccessRequested>> RequestAsync(PowerLoomDbContext db, AccessRequestInput input, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        await db.Database.ExecuteSqlAsync($"select pg_advisory_xact_lock(hashtextextended({LockKeyOf(input.Vault, input.Kind, input.Resource)}, 0))", cancellation);

        var existing = await OpenRequestAsync(db, input, cancellation);
        var request = existing is null ? await CreateAsync(db, input, cancellation) : Outcome<AccessRequested>.Success(new AccessRequested(existing, false));

        if (request.Ok)
            await AnchorAsync(db, input.AgentTaskId, request.Value!.Id, cancellation);

        await transaction.CommitAsync(cancellation);

        return request;
    }

    private static Task<string?> OpenRequestAsync(PowerLoomDbContext db, AccessRequestInput input, CancellationToken cancellation)
    {
        return db.LocalItems
            .FromSql($"select * from local_item where kind = 'human' and vault = {input.Vault} and data->'accessRequest'->>'kind' = {input.Kind} and data->'accessRequest'->>'resource' = {input.Resource}")
            .Where(item => item.Status == ItemStatus.Open || item.Status == ItemStatus.InProgress)
            .OrderBy(item => item.CreatedAt)
            .Select(item => (string?)item.Id)
            .FirstOrDefaultAsync(cancellation);
    }

    private static async Task<Outcome<AccessRequested>> CreateAsync(PowerLoomDbContext db, AccessRequestInput input, CancellationToken cancellation)
    {
        var data = input.Data.GetRawText();
        var problem = AnswerForms.ProblemOfNewItem(data);

        if (problem is not null)
            return Outcome<AccessRequested>.Failure(problem);

        var id = input.PbiId is null ? await ItemIds.NextGlobalAsync(db, Prefix, cancellation) : await ItemIds.NextAsync(db, Prefix, input.PbiId.Value, cancellation);

        db.LocalItems.Add(new LocalItem
        {
            Id = id,
            Kind = ItemKinds.Human,
            PbiId = input.PbiId,
            Vault = input.Vault,
            ParentId = input.AgentTaskId,
            Title = input.Title[..Math.Min(input.Title.Length, TitleMax)],
            Status = ItemStatus.Open,
            Assignee = HumanTasks.Assignee,
            Body = input.Body,
            Data = data,
            CreatedByRun = input.RunId,
            HeldBy = "[]",
        });

        await db.SaveChangesAsync(cancellation);

        return Outcome<AccessRequested>.Success(new AccessRequested(id, true));
    }

    // Evaluated against the locked current row, rather than replacing a stale snapshot of its JSON.
    private static async Task AnchorAsync(PowerLoomDbContext db, string? agentTaskId, string requestId, CancellationToken cancellation)
    {
        if (agentTaskId is null)
            return;

        await db.Database.ExecuteSqlAsync($$"""
            update local_item set data = jsonb_set(coalesce(data, '{}'::jsonb), '{rerunAfter}',
                case when coalesce(data->'rerunAfter', '[]'::jsonb) @> jsonb_build_array({{requestId}}::text)
                    then coalesce(data->'rerunAfter', '[]'::jsonb)
                    else coalesce(data->'rerunAfter', '[]'::jsonb) || jsonb_build_array({{requestId}}::text) end)
            where id = {{agentTaskId}}
            """, cancellation);
    }
}
