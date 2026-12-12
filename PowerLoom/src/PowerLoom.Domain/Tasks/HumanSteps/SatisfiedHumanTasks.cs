using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.HumanSteps.Models;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Domain.Tasks.HumanSteps;

// A person's task asks for PowerLoom settings that are already set: a worker's "enable the repos" step the Coordinator then saved itself
// (KI-061). PowerLoom compares the task with what the PBI has, so the flow doesn't wait on a person for nothing: an open task whose every
// step is a pbi.repos, pbi.skills or pbi.branch target that now holds is closed as Done by PowerLoom, whoever made the change (user decision
// 2026-12-13: agent options and budgets are never closed this way).
public static class SatisfiedHumanTasks
{
    public const string Actor = "powerloom";

    private const string AlreadySet = "Done in PowerLoom: already set";

    // The tasks closed; the caller advances their flows.
    public static async Task<List<LocalItem>> CloseMetAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var tasks = await OpenTasksTargetingAsync(db, adoId, cancellation);
        var closed = new List<LocalItem?>();

        foreach (var task in tasks)
        {
            closed.Add(await CloseIfMetAsync(db, task, cancellation));
        }

        return closed.OfType<LocalItem>().ToList();
    }

    private static Task<List<LocalItem>> OpenTasksTargetingAsync(PowerLoomDbContext db, int adoId, CancellationToken cancellation)
    {
        var targeting = JsonSerializer.Serialize(new[] { new { target = new { adoId } } });

        return db.LocalItems
            .FromSql($"select * from local_item where kind = 'human' and assignee = 'human' and status in ('open', 'in-progress') and data->'steps' @> cast({targeting} as jsonb) order by id")
            .ToListAsync(cancellation);
    }

    private static async Task<LocalItem?> CloseIfMetAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var notes = await MetNotesAsync(db, task, cancellation);

        if (notes is null)
            return null;

        var closed = await ItemClosing.CloseHeldAsync(db, task, DoneRequestOf(task, notes), cancellation, Actor);

        return closed.Ok ? task : null;
    }

    // One note per step when every step is met, else null.
    private static async Task<List<string>?> MetNotesAsync(PowerLoomDbContext db, LocalItem task, CancellationToken cancellation)
    {
        var targets = PbiStepTargets.ReadAll(task.Data);

        if (targets.Count == 0 || targets.Contains(null))
            return null;

        var settings = await PbiSettingsReader.LoadAsync(db, targets.Select(target => target!.AdoId).Distinct().ToArray(), cancellation);
        var notes = targets.Select(target => StepSatisfaction.NoteOf(target!, settings)).ToList();

        return notes.Contains(null) ? null : notes.OfType<string>().ToList();
    }

    // A task with the form its steps make answers each step; one with a form of its own takes the steps' lines in its comment, as the task's
    // controls write them (a required field of that form it can't fill leaves the task open).
    private static CloseItemRequest DoneRequestOf(LocalItem task, List<string> notes)
    {
        var lines = notes.Select(note => $"{AlreadySet} ({note})").ToList();

        if (!AnswerForms.IsMadeOfSteps(task.Data))
            return new CloseItemRequest(task.Id, task.PbiId, CloseDecision.Done, string.Join("\n", lines.Select((line, index) => $"Step {index + 1}: {line}")), false);

        var answers = lines.Select((line, index) => KeyValuePair.Create($"step{index + 1}", JsonSerializer.SerializeToElement(line)));

        return new CloseItemRequest(task.Id, task.PbiId, CloseDecision.Done, null, false, new Dictionary<string, JsonElement>(answers));
    }
}
