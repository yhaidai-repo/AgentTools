using PowerLoom.Contracts.Confluence;
using PowerLoom.Contracts.Documents;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.AgentRun;
using PowerLoom.Features.Agents.Dispatch.Models;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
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
// away meanwhile waits on the saga's busy retry, as before. A task whose provider (its own model's, else its agent's) reached
// its usage limit starts nothing: it waits for the reset, held with the reason (added to its other holds), still open and not
// failed; the agent's other tasks and the agents of other providers dispatch as usual.
public static class DispatchAgentHandler
{
    public const string Actor = "dispatch";

    // How many open tasks one query hands out; a batch is usually a few.
    private const int PageSize = 50;

    // A held task stays open and every dispatch checks it again, so one message checks at most this many tasks (plan decision D30);
    // when that leaves tasks unchecked and room in the batch, the message sends itself on after the last task it checked.
    private const int MaxChecked = 100;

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
        var waiting = await HoldLimitedAsync(db, global, agent, sagaLiveSince, message.Explicit, logger, cancellation);

        if (waiting > 0 && waiting >= open)
        {
            logger.LogInformation("dispatch {Agent}: all {Open} open task(s) wait for a provider's usage limit", agent.Id, open);

            return;
        }

        var slots = await FreeSlotsAsync(runner, cancellation);
        var batch = Math.Min(agent.BatchSize, slots ?? int.MaxValue);

        if (batch == 0 && open > 0)
        {
            logger.LogInformation("dispatch {Agent}: every slot of the runner is busy; {Open} open task(s) wait for the next dispatch", agent.Id, open);

            return;
        }

        var room = message.Resume is null ? batch : Math.Min(batch, message.Resume.Room);
        var walk = await StartTasksAsync(db, bus, global, agent, room, message.Explicit, message.Resume?.After, sagaLiveSince, logger, cancellation);

        await ContinueAsync(bus, message, walk.Next);
        await RecheckWhenFinishingAsync(db, bus, agent, message, sagaLiveSince, cancellation);

        logger.LogInformation("dispatch {Agent}: started {Started} of {Open} open task(s)", agent.Id, walk.Started, open);
    }

    // Each limited provider holds, in one update, the open tasks that run on it; returns how many tasks wait for a limit.
    private static async Task<int> HoldLimitedAsync(PowerLoomDbContext db, AgentsGlobal global, AgentSummary agent, DateTime sagaLiveSince, bool explicitRun, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var waiting = 0;

        foreach (var (provider, limit) in global.LimitedProviders(DateTimeOffset.UtcNow))
        {
            var ids = await OpenAgentTasks.IdsOnProviderAsync(db, agent.Id, agent.Handles, sagaLiveSince, explicitRun, provider, agent.Provider, cancellation);
            var held = await TaskClaims.HoldAllAsync(db, ids, limit.Reason, cancellation);

            logger.LogInformation("dispatch {Agent}: {Reason}; {Waiting} task(s) wait, {Held} newly held", agent.Id, limit.Reason, ids.Count, held);
            waiting += ids.Count;
        }

        return waiting;
    }

    private static async Task ContinueAsync(IMessageBus bus, DispatchAgent message, DispatchResume? next)
    {
        if (next is not null)
            await bus.PublishAsync(message with { Resume = next });
    }

    // One follow-up per pass, never explicit (a person's run must not keep starting by-hand tasks later), at most SagaRecheckDelays.Length per trigger.
    private static async Task RecheckWhenFinishingAsync(PowerLoomDbContext db, IMessageBus bus, AgentSummary agent, DispatchAgent message, DateTime sagaLiveSince, CancellationToken cancellation)
    {
        if (message.Recheck >= SagaRecheckDelays.Length || message.Resume is not null)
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

    // Walks the open tasks in dispatch order, a page at a time, until the batch is started or MaxChecked tasks were checked. A held
    // task stays open and is skipped, so a page may start nothing; the next one starts after the last task of the one before. A walk
    // that stops at MaxChecked with room left hands the rest to the next message (the first one already scheduled the saga rechecks).
    private static async Task<DispatchWalk> StartTasksAsync(PowerLoomDbContext db, IMessageBus bus, AgentsGlobal global, AgentSummary agent, int batch, bool explicitRun, OpenTaskKey? after, DateTime sagaLiveSince, ILogger<DispatchAgent> logger, CancellationToken cancellation)
    {
        var last = after;
        var checkedTasks = 0;
        var started = 0;
        var isLastPage = false;

        while (started < batch && !isLastPage && checkedTasks < MaxChecked)
        {
            var take = Math.Min(PageSize, MaxChecked - checkedTasks);
            var page = await OpenAgentTasks.PageAfterAsync(db, agent.Id, agent.Handles, sagaLiveSince, explicitRun, last, take, cancellation);

            started += await StartPageAsync(db, bus, global, agent, page.Tasks, batch - started, ClaimActorOf(explicitRun), sagaLiveSince, logger, cancellation);
            checkedTasks += page.Tasks.Count;
            last = page.Last ?? last;
            isLastPage = page.Tasks.Count < take;
        }

        if (started >= batch || isLastPage)
            return new DispatchWalk(started, null);

        logger.LogInformation("dispatch {Agent}: checked {Checked} open tasks and started {Started}; the next message goes on after them", agent.Id, checkedTasks, started);

        return new DispatchWalk(started, new DispatchResume(last!, batch - started));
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

        var wakeUp = await CoordinatorWake.CheckAsync(db, task, cancellation);
        var reasons = await ReasonsToWaitAsync(db, bus, agent, task, wakeUp, cancellation);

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

    // Collecting the documents and fetching the missing pages call ADO and Confluence, so a task held for another reason is not given
    // them every pass. They run when the first check passes, or when the agent waits for linked documents (they are what settles that
    // wait, so without them such a task would never leave it); the check that decides is made after them.
    private static async Task<List<string>> ReasonsToWaitAsync(PowerLoomDbContext db, IMessageBus bus, AgentSummary agent, LocalItem task, CoordinatorWakeUp wakeUp, CancellationToken cancellation)
    {
        var reasons = await TaskValidation.ValidateAsync(db, task, agent.Id, agent.WaitFor, agent.WebAccess, wakeUp.WaivedExecution, cancellation);

        if (reasons.Count > 0 && !agent.WaitFor.Contains(TaskValidation.LinkedDocuments))
        {
            return reasons;
        }

        await CollectDocumentsAsync(bus, agent, task);
        await SyncPagesAsync(bus, task, PageSyncScope.Missing);

        return await TaskValidation.ValidateAsync(db, task, agent.Id, agent.WaitFor, agent.WebAccess, wakeUp.WaivedExecution, cancellation);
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
