using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Domain.Tasks;

public static class HumanTasks
{
    public const string Assignee = "human";

    private const string Prefix = "HT";
    private const int TitleMax = 120;

    // The callers here are the app's own (a rejected draft, a document to attach), whose data holds no agent-written form; a
    // malformed form is their bug, not an expected failure.
    public static async Task<string> CreateAsync(PowerLoomDbContext db, NewHumanTask task, CancellationToken cancellation)
    {
        var formProblem = AnswerForms.ProblemOfNewItem(task.Data);

        if (formProblem is not null)
            throw new ArgumentException(formProblem.Detail, nameof(task));

        var id = await NextIdAsync(db, task.AdoId, cancellation);
        var vault = await VaultOfAsync(db, task, cancellation);

        db.LocalItems.Add(new LocalItem
        {
            Id = id,
            Kind = ItemKinds.Human,
            PbiId = task.AdoId,
            ParentId = task.ParentId,
            FlowExecutionId = task.FlowExecutionId,
            Vault = vault,
            Title = task.Title[..Math.Min(task.Title.Length, TitleMax)],
            Status = ItemStatus.Open,
            Assignee = Assignee,
            Body = task.Body,
            Data = task.Data,
            CreatedByRun = task.RunId,
            HeldBy = "[]",
        });

        await db.SaveChangesAsync(cancellation);

        return id;
    }

    private static Task<string> NextIdAsync(PowerLoomDbContext db, int? adoId, CancellationToken cancellation)
    {
        return adoId is null ? ItemIds.NextGlobalAsync(db, Prefix, cancellation) : ItemIds.NextAsync(db, Prefix, adoId.Value, cancellation);
    }

    private static async Task<string> VaultOfAsync(PowerLoomDbContext db, NewHumanTask task, CancellationToken cancellation)
    {
        if (task.AdoId is null)
            return task.Vault ?? throw new ArgumentException("A task without a PBI needs its vault.", nameof(task));

        return await db.WorkItems.AsNoTracking().Where(row => row.AdoId == task.AdoId).Select(row => row.Vault).SingleAsync(cancellation);
    }
}
