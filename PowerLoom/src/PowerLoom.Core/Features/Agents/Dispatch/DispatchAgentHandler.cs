using PowerLoom.Contracts.Confluence;
using PowerLoom.Contracts.Documents;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.AgentConfig.Models;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using Microsoft.Extensions.Options;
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

    // How many open tasks one query hands out; a batch is usually a few.
    private const int PageSize = 50;

    // A task whose previous run's saga is still alive is skipped; up to this many follow-up passes come after these delays. A task
    // whose row outlives them waits for the next scheduled dispatch, which deletes the row once it is stale.
    private static readonly TimeSpan[] SagaRecheckDelays = [TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(90)];

    public static async Task Handle(DispatchAgent message, PowerLoomDbContext db, AgentConfigReader agents, IRunnerClient runner, IOptions<RunnerOptions> runnerOptions, IMessageBus bus, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var agent = await agents.ReadAsync(message.AgentId, cancellation);
        var global = await agents.GlobalAsync(cancellation);
        var skip = SkipReason(global, agent);

        if (skip is not null || agent is null)
        {
            logger.LogInformation("dispatch {Agent}: skipped ({Reason})", message.AgentId, skip);

            return;
        }

        var sagaLiveSince = StaleAgentRunSagas.LiveSince(agent, runnerOptions.Value);

        if (message.TaskId is not null)
        {
            await StartOneAsync(db, bus, runner, global, agent, message.TaskId, sagaLiveSince, logger, cancellation);

            return;
        }

        var open = await OpenAgentTasks.CountAsync(db, agent.Id, agent.Handles, sagaLiveSince, message.Explicit, cancellation);
        var limit = global.LimitOf(agent.Provider, DateTimeOffset.UtcNow);

        if (limit is not null)
        {
            var held = await TaskClaims.HoldAllAsync(db, await OpenAgentTasks.IdsAsync(db, agent.Id, agent.Handles, sagaLiveSince, message.Explicit, cancellation), limit.Reason, cancellation);

            logger.LogInformation("dispatch {Agent}: {Reason}; {Open} open task(s) wait, {Held} newly held", agent.Id, limit.Reason, open, held);

            return;
        }

        var slots = await FreeSlotsAsync(runner, cancellation);
        var batch = Math.Min(agent.BatchSize, slots ?? int.MaxValue);

        if (batch == 0 && open > 0)
        {
            logger.LogInformation("dispatch {Agent}: every slot of the runner is busy; {Open} open task(s) wait for the next dispatch", agent.Id, open);

            return;
        }

        var started = await StartTasksAsync(db, bus, global, agent, batch, message.Explicit, sagaLiveSince, logger, cancellation);

        await RecheckWhenFinishingAsync(db, bus, agent, message, sagaLiveSince, cancellation);

        logger.LogInformation("dispatch {Agent}: started {Started} of {Open} open task(s)", agent.Id, started, open);
    }

    // One follow-up per pass, never explicit (a person's run must not keep starting by-hand tasks later), at most SagaRecheckDelays.Length per trigger.
    private static async Task RecheckWhenFinishingAsync(PowerLoomDbContext db, IMessageBus bus, AgentSummary agent, DispatchAgent message, DateTime sagaLiveSince, CancellationToken cancellation)
    {
        if (message.Recheck >= SagaRecheckDelays.Length)
            return;

        if (await OpenAgentTasks.AnyFinishingAsync(db, agent.Id, agent.Handles, sagaLiveSince, message.Explicit, cancellation))
            await bus.ScheduleAsync(new DispatchAgent(agent.Id, Recheck: message.Recheck + 1), SagaRecheckDelays[message.Recheck]);
    }

    // A person's start of one named task: only it goes through the validator and to the runner, whatever else the agent has open. It
    // waits like any task when the provider's limit is reached or no runner slot is free.
    private static async Task StartOneAsync(PowerLoomDbContext db, IMessageBus bus, IRunnerClient runner, AgentsGlobal global, AgentSummary agent, string taskId, DateTime sagaLiveSince, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var task = await OpenAgentTasks.FindAsync(db, agent.Id, agent.Handles, sagaLiveSince, taskId, cancellation);

        if (task is null)
        {
            logger.LogInformation("dispatch {Agent}: {Task} is not an open task it takes", agent.Id, taskId);

            return;
        }

        var limit = LimitOfTask(global, agent, task);

        if (limit is not null)
        {
            await TaskClaims.HoldAllAsync(db, [task.Id], limit.Reason, cancellation);
            logger.LogInformation("dispatch {Agent}: {Reason}; {Task} waits", agent.Id, limit.Reason, task.Id);

            return;
        }

        if (await FreeSlotsAsync(runner, cancellation) == 0)
        {
            logger.LogInformation("dispatch {Agent}: every slot of the runner is busy; {Task} waits for the next start", agent.Id, task.Id);

            return;
        }

        var isStarted = await TryStartAsync(db, bus, global, agent, task, TaskClaims.PersonStartActor, sagaLiveSince, logger, cancellation);

        logger.LogInformation("dispatch {Agent}: {Task} {Result}", agent.Id, task.Id, isStarted ? "started" : "not started");
    }

    // Walks the open tasks in dispatch order, a page at a time, until the batch is started. A held task stays open and is
    // skipped, so a page may start nothing; the next one leaves out the tasks already seen.
    private static async Task<int> StartTasksAsync(PowerLoomDbContext db, IMessageBus bus, AgentsGlobal global, AgentSummary agent, int batch, bool explicitRun, DateTime sagaLiveSince, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var seen = new List<string>();
        var started = 0;
        var isLastPage = false;

        while (started < batch && !isLastPage)
        {
            var page = await OpenAgentTasks.ListAsync(db, agent.Id, agent.Handles, sagaLiveSince, explicitRun, seen, PageSize, cancellation);

            started += await StartPageAsync(db, bus, global, agent, page, batch - started, ClaimActorOf(explicitRun), sagaLiveSince, logger, cancellation);
            seen.AddRange(page.Select(task => task.Id));
            isLastPage = page.Count < PageSize;
        }

        return started;
    }

    private static string ClaimActorOf(bool explicitRun) => explicitRun ? TaskClaims.PersonStartActor : Actor;

    private static async Task<int> StartPageAsync(PowerLoomDbContext db, IMessageBus bus, AgentsGlobal global, AgentSummary agent, List<LocalItem> page, int room, string claimActor, DateTime sagaLiveSince, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var started = 0;

        foreach (var task in page.TakeWhile(_ => started < room))
            started += await TryStartAsync(db, bus, global, agent, task, claimActor, sagaLiveSince, logger, cancellation) ? 1 : 0;

        return started;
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
    private static async Task<bool> TryStartAsync(PowerLoomDbContext db, IMessageBus bus, AgentsGlobal global, AgentSummary agent, LocalItem task, string claimActor, DateTime sagaLiveSince, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var refusals = await HandoffGates.RefusalsAsync(db, task, cancellation);

        if (refusals.Count > 0)
        {
            await TaskClaims.BlockAsync(db, task.Id, refusals, Actor, cancellation);
            await PbiChanges.PublishItemAsync(db, bus, task.PbiId, task.Id, Actor, cancellation);

            return false;
        }

        if (await HoldForTaskLimitAsync(db, global, agent, task, cancellation))
        {
            return false;
        }

        await CollectDocumentsAsync(bus, agent, task);
        await SyncPagesAsync(bus, task, PageSyncScope.Missing);

        var wakeUp = await CoordinatorWake.CheckAsync(db, task, cancellation);
        var reasons = await TaskValidation.ValidateAsync(db, task, agent.Id, agent.WaitFor, agent.WebAccess, wakeUp.WaivedExecution, cancellation);

        if (reasons.Count > 0)
        {
            await TaskClaims.HoldAsync(db, task.Id, [.. reasons, .. wakeUp.WaitsForPerson], cancellation);

            return false;
        }

        await SyncPagesAsync(bus, task, PageSyncScope.All);

        await StaleAgentRunSagas.DeleteAsync(db, task.Id, sagaLiveSince, logger, cancellation);

        if (!await TaskClaims.ClaimAsync(db, task.Id, claimActor, cancellation))
            return false;

        await CoordinatorWake.RecordAsync(db, task.Id, wakeUp, cancellation);
        await bus.PublishAsync(new AgentRunRequested(task.Id, agent.Id, task.PbiId, task.Vault, agent.TimeoutMinutes));
        await PbiChanges.PublishItemAsync(db, bus, task.PbiId, task.Id, Actor, cancellation);

        return true;
    }

    // A task with a model of its own (data.runModel) runs on that model's provider, which the runner checks (withTaskModel): the
    // limit of that provider holds it here, so it is not claimed only to be handed back by the runner.
    private static async Task<bool> HoldForTaskLimitAsync(PowerLoomDbContext db, AgentsGlobal global, AgentSummary agent, LocalItem task, CancellationToken cancellation)
    {
        var limit = LimitOfTask(global, agent, task);

        if (limit is null)
        {
            return false;
        }

        await TaskClaims.HoldAllAsync(db, [task.Id], limit.Reason, cancellation);

        return true;
    }

    private static ProviderLimit? LimitOfTask(AgentsGlobal global, AgentSummary agent, LocalItem task)
    {
        return global.LimitOf(ModelProviders.OfTask(task.Data, agent.Provider), DateTimeOffset.UtcNow);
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
