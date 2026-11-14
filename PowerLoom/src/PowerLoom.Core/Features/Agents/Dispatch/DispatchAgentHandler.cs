using PowerLoom.Contracts.Confluence;
using PowerLoom.Contracts.Documents;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using Wolverine;

namespace PowerLoom.Features.Agents.Dispatch;

// One dispatch at a time (the "dispatch" queue): the agent's open tasks in priority order, each through the validator;
// a held task keeps its reasons, a valid one is claimed and its run started, up to the agent's batch size and the
// runner's free slots (one source for the limit: the runner's /health). A task claimed past a slot the runner gave
// away meanwhile waits on the saga's busy retry, as before. An agent whose provider reached its usage limit starts
// nothing: its open tasks wait for the reset, held with the reason (added to their other holds), still open and not failed;
// the agents of other providers dispatch as usual.
public static class DispatchAgentHandler
{
    public const string Actor = "dispatch";

    public static async Task Handle(DispatchAgent message, PowerLoomDbContext db, AgentConfigReader agents, IRunnerClient runner, IMessageBus bus, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var agent = await agents.ReadAsync(message.AgentId, cancellation);
        var global = await agents.GlobalAsync(cancellation);
        var skip = SkipReason(global, agent);

        if (skip is not null || agent is null)
        {
            logger.LogInformation("dispatch {Agent}: skipped ({Reason})", message.AgentId, skip);

            return;
        }

        var tasks = await OpenAgentTasks.ListAsync(db, agent.Id, agent.Handles, message.Explicit, cancellation);
        var limit = global.LimitOf(agent.Provider, DateTimeOffset.UtcNow);

        if (limit is not null)
        {
            var held = await TaskClaims.HoldAllAsync(db, tasks.Select(task => task.Id).ToList(), limit.Reason, cancellation);

            logger.LogInformation("dispatch {Agent}: {Reason}; {Open} open task(s) wait, {Held} newly held", agent.Id, limit.Reason, tasks.Count, held);

            return;
        }

        var slots = await FreeSlotsAsync(runner, cancellation);
        var batch = Math.Min(agent.BatchSize, slots ?? int.MaxValue);
        var started = 0;

        if (batch == 0 && tasks.Count > 0)
        {
            logger.LogInformation("dispatch {Agent}: every slot of the runner is busy; {Open} open task(s) wait for the next dispatch", agent.Id, tasks.Count);

            return;
        }

        foreach (var task in tasks.TakeWhile(_ => started < batch))
            started += await TryStartAsync(db, bus, agent, task, cancellation) ? 1 : 0;

        logger.LogInformation("dispatch {Agent}: started {Started} of {Open} open task(s)", agent.Id, started, tasks.Count);
    }

    // The runner's free slots now; null (the runner is down, or an older runner without slots) caps nothing: a claimed
    // task waits on the saga's busy retry.
    private static async Task<int?> FreeSlotsAsync(IRunnerClient runner, CancellationToken cancellation)
    {
        var health = await runner.HealthAsync(cancellation);

        return health.Reachable ? health.FreeSlots : null;
    }

    private static string? SkipReason(AgentsGlobal global, AgentSummary? agent)
    {
        if (agent is null)
            return "not configured";

        if (!agent.Enabled)
            return "disabled";

        return global.IsPaused(DateTimeOffset.UtcNow) ? "agents paused" : null;
    }

    // The PBI's linked documents are collected and its Confluence pages checked when a task on it is about to start
    // (user decision 2026-10-02): a page still missing is fetched before the checks, and a valid task's pages are
    // brought to their current version. A task a hand-off gate refused (a review asked for changes or was cancelled) is
    // blocked with the gate's reasons first: waiting would never release it.
    private static async Task<bool> TryStartAsync(PowerLoomDbContext db, IMessageBus bus, AgentSummary agent, LocalItem task, CancellationToken cancellation)
    {
        var refusals = await HandoffGates.RefusalsAsync(db, task, cancellation);

        if (refusals.Count > 0)
        {
            await TaskClaims.BlockAsync(db, task.Id, refusals, Actor, cancellation);
            await PbiChanges.PublishItemAsync(db, bus, task.PbiId, task.Id, Actor, cancellation);

            return false;
        }

        await CollectDocumentsAsync(bus, agent, task);
        await SyncPagesAsync(bus, task, PageSyncScope.Missing);

        var reasons = await TaskValidation.ValidateAsync(db, task, agent.Id, agent.WaitFor, agent.WebAccess, cancellation);

        if (reasons.Count > 0)
        {
            await TaskClaims.HoldAsync(db, task.Id, reasons, cancellation);

            return false;
        }

        await SyncPagesAsync(bus, task, PageSyncScope.All);

        if (!await TaskClaims.ClaimAsync(db, task.Id, Actor, cancellation))
            return false;

        await bus.PublishAsync(new AgentRunRequested(task.Id, agent.Id, task.PbiId, task.Vault, agent.TimeoutMinutes));
        await PbiChanges.PublishItemAsync(db, bus, task.PbiId, task.Id, Actor, cancellation);

        return true;
    }

    private static async Task CollectDocumentsAsync(IMessageBus bus, AgentSummary agent, LocalItem task)
    {
        if (task.PbiId is not null)
            await bus.InvokeAsync(new CollectLinkedDocuments(task.Vault, task.PbiId.Value, AskForWebPages: !agent.WebAccess));
    }

    private static async Task SyncPagesAsync(IMessageBus bus, LocalItem task, PageSyncScope scope)
    {
        if (task.PbiId is not null)
            await bus.InvokeAsync(new SyncPbiPages(task.Vault, task.PbiId.Value, scope));
    }
}
