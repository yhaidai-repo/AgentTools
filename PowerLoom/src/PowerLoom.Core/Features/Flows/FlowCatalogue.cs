using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Flows.Mail;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Features.Flows;

// The saved flows (PowerLoom Flow phase 1): a save checks the definition and bumps the version; a change applies to
// executions started after it (the running ones keep their snapshot).
public sealed class FlowCatalogue(PowerLoomDbContext db, AgentConfigReader agents)
{
    private const string IdPrefix = "FL";
    private const int MaxDescriptionLength = 200;

    public async Task<Outcome<Flow>> SaveAsync(FlowInput input, CancellationToken cancellation)
    {
        var name = input.Name.Trim();

        if (name.Length == 0)
            return Failure(Problem.Invalid("A flow needs a name."));

        if (!await db.VaultExistsAsync(input.Vault, cancellation))
            return Failure(Problem.NotFound($"{input.Vault} isn't a vault."));

        var row = input.Id is null ? null : await db.Flows.SingleOrDefaultAsync(flow => flow.Id == input.Id, cancellation);

        if (input.Id is not null && row is null)
            return Failure(Problem.NotFound($"Flow {input.Id} doesn't exist any more."));

        if (row is not null && row.Vault != input.Vault)
            return Failure(Problem.Invalid($"Flow {row.Id} belongs to vault {row.Vault}; it can't move to {input.Vault}."));

        var trigger = TriggerOf(input.Trigger, row);
        var approval = ApprovalOf(input.Approval, row);
        var filter = FilterOf(input.TriggerFilter, trigger, row);
        var schedule = ScheduleOf(input.Schedule, trigger, row);
        var description = DescriptionOf(input.Description, row);
        var definition = DefinitionOf(input.Definition, row);
        var problem = FlowDefinitionRules.Check(definition, trigger, approval) ?? MailFilterJson.ProblemOf(trigger, filter) ?? FlowScheduleJson.ProblemOf(trigger, schedule, SavedScheduleOf(row)) ?? await FlowDefinitionRules.CheckAgentsAsync(definition, agents, cancellation);

        if (description is not null && description.Length > MaxDescriptionLength)
            return Failure(Problem.Invalid($"A flow's description is at most {MaxDescriptionLength} characters."));

        if (problem is not null)
            return Failure(problem);

        if (await db.Flows.AnyAsync(flow => flow.Vault == input.Vault && flow.Name == name && flow.Id != input.Id, cancellation))
            return Failure(NameTaken(input.Vault, name));

        if (row is null)
            row = db.Flows.Add(new Flow { Id = await ItemIds.NextGlobalAsync(db, IdPrefix, cancellation), Vault = input.Vault, Version = 1, CreatedAt = DateTime.UtcNow }).Entity;
        else
            row.Version += 1;

        row.Name = name;
        row.Definition = FlowJson.Serialize(StoredDefinitionOf(definition));
        row.Trigger = trigger;
        row.TriggerFilter = MailFilterJson.Serialize(filter);
        row.Schedule = FlowScheduleJson.Stamped(schedule, row.Schedule, DateTime.UtcNow);
        row.Approval = approval;
        row.Description = description;
        row.UpdatedAt = DateTime.UtcNow;

        return await StoreAsync(row, cancellation);
    }

    private async Task<Outcome<Flow>> StoreAsync(Flow row, CancellationToken cancellation)
    {
        try
        {
            await db.SaveChangesAsync(cancellation);

            return Outcome<Flow>.Success(row);
        }
        catch (DbUpdateException error) when (FlowNameConflicts.IsNameTaken(error))
        {
            db.ChangeTracker.Clear();

            return Failure(NameTaken(row.Vault, row.Name));
        }
    }

    private static Problem NameTaken(string vault, string name) => Problem.Conflict($"Vault {vault} already has a flow named \"{name}\".");

    // A fixed flow keeps its loops (WithKeptLoops). The edges of an orchestrated flow are what its entry node may call, not calls in order,
    // so it has no loops: neither the ones it had as a fixed flow nor any sent with it, and no round limit ever applies to its workers.
    private static FlowDefinitionInput DefinitionOf(FlowDefinitionInput requested, Flow? row)
    {
        return requested.Kind == FlowKinds.Orchestrated ? requested with { Loops = null } : WithKeptLoops(requested, row);
    }

    // A fixed flow is stored with the loops its edges form written in (FlowLoops.Resolved); an orchestrated one as it was checked.
    private static FlowDefinitionInput StoredDefinitionOf(FlowDefinitionInput definition)
    {
        return definition.Kind == FlowKinds.Orchestrated ? definition : FlowLoops.Resolved(definition);
    }

    // Left out (null), the flow keeps the maximum rounds of its loops (matched by the closing edge's id), as it keeps its trigger: the Flow
    // canvas and the MCP save send none. An empty list sets every loop back to the default.
    private static FlowDefinitionInput WithKeptLoops(FlowDefinitionInput definition, Flow? row)
    {
        return definition.Loops is null && row is not null ? definition with { Loops = FlowJson.Parse(row.Definition).Loops } : definition;
    }

    // Left out (null), the flow keeps the trigger it has (none for a new flow), so a caller that doesn't know the setting, like an older
    // Flow app, doesn't wipe it; "none" (or blank) takes it away.
    private static string? TriggerOf(string? requested, Flow? row)
    {
        if (requested is null)
            return row?.Trigger;

        return string.IsNullOrWhiteSpace(requested) || requested.Trim() == FlowTriggers.None ? null : requested.Trim();
    }

    // The filter belongs to the New mail trigger only: left out (null) the flow keeps its own while it stays on that trigger, any other
    // trigger has none.
    private static MailTriggerFilter? FilterOf(MailTriggerFilter? requested, string? trigger, Flow? row)
    {
        if (trigger != FlowTriggers.NewMail)
            return null;

        return requested is null ? MailFilterJson.Parse(row?.TriggerFilter) : MailFilterJson.Normalised(requested);
    }

    // What a flow on the Schedule trigger has now; none for a new flow or one on another trigger.
    private static FlowSchedule? SavedScheduleOf(Flow? row)
    {
        return row?.Trigger == FlowTriggers.Schedule ? FlowScheduleJson.Parse(row.Schedule) : null;
    }

    // The schedule belongs to the Schedule trigger only: left out (null) the flow keeps its own while it stays on that trigger, any other
    // trigger has none.
    private static FlowSchedule? ScheduleOf(FlowSchedule? requested, string? trigger, Flow? row)
    {
        if (trigger != FlowTriggers.Schedule)
        {
            return null;
        }

        return requested is null ? FlowScheduleJson.Parse(row?.Schedule) : FlowScheduleJson.Normalised(requested);
    }

    // Left out (null), the flow keeps its description; blank takes it away.
    private static string? DescriptionOf(string? requested, Flow? row)
    {
        if (requested is null)
            return row?.Description;

        return string.IsNullOrWhiteSpace(requested) ? null : requested.Trim();
    }

    // Left out (null), the flow keeps its approval (ask for a new flow).
    private static string ApprovalOf(string? requested, Flow? row)
    {
        if (string.IsNullOrWhiteSpace(requested))
            return row?.Approval ?? RunConfigs.Ask;

        return requested.Trim();
    }

    // The position isn't part of the definition: no version bump, and the update time (the saved time the app shows) stays.
    public async Task<Outcome<Flow>> MoveAsync(string id, string vault, FlowPosition position, CancellationToken cancellation)
    {
        var row = await db.Flows.SingleOrDefaultAsync(flow => flow.Id == id && flow.Vault == vault, cancellation);

        if (row is null)
            return Failure(Problem.NotFound($"Flow {id} doesn't exist any more."));

        row.Position = FlowJson.SerializePosition(position);

        await db.SaveChangesAsync(cancellation);

        return Outcome<Flow>.Success(row);
    }

    // Takes the flow's finished executions with it (cascade); a running one keeps the flow.
    public async Task<Outcome<string>> DeleteAsync(string id, string vault, CancellationToken cancellation)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellation);

        var flow = await LockAsync(id, vault, cancellation);

        if (flow is null)
            return Outcome<string>.Failure(Problem.NotFound($"Flow {id} doesn't exist any more."));

        if (await db.FlowExecutions.AnyAsync(execution => execution.FlowId == id && execution.Status == FlowStatuses.Running, cancellation))
            return Outcome<string>.Failure(Problem.Conflict($"Flow {id} has a running execution; cancel it first."));

        await db.StatusHistories.Where(row => row.EntityKind == EntityKind.FlowExecution && db.FlowExecutions.Any(execution => execution.FlowId == id && execution.Id == row.EntityId)).ExecuteDeleteAsync(cancellation);

        db.Flows.Remove(flow);
        await db.SaveChangesAsync(cancellation);
        await transaction.CommitAsync(cancellation);

        return Outcome<string>.Success(flow.Name);
    }

    // An execution starting for the flow needs a share of its row, so it waits for the delete or is seen by the check that follows the lock.
    private async Task<Flow?> LockAsync(string id, string vault, CancellationToken cancellation)
    {
        var rows = await db.Flows.FromSql($"select * from flow where id = {id} and vault = {vault} for update").ToListAsync(cancellation);

        return rows.SingleOrDefault();
    }

    public static SavedFlow Summary(Flow row) => new(row.Id, row.Vault, row.Name, row.Version, FlowJson.Parse(row.Definition), row.CreatedAt, row.UpdatedAt, row.Trigger, row.Approval, MailFilterJson.Parse(row.TriggerFilter), row.Description, FlowScheduleJson.Parse(row.Schedule));

    private static Outcome<Flow> Failure(Problem problem) => Outcome<Flow>.Failure(problem);
}
