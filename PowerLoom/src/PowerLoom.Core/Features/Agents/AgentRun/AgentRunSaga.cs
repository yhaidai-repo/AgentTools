using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Agents.Dispatch;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Tasks;
using PowerLoom.Infrastructure.AgentConfig;
using PowerLoom.Infrastructure.Runner;
using PowerLoom.Infrastructure.Runner.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using Wolverine;

namespace PowerLoom.Features.Agents.AgentRun;

// One claimed task from the request to the runner until its callback: the runner keeps everything inside the run
// (run row, attempts, blocked, the provider's usage-limit hold); the saga does what comes after (hand-on, status, notes) and gives
// up a run without a callback. Identified by the task: a task is run once at a time.
public sealed class AgentRunSaga : Saga
{
    private const string Actor = "dispatch";

    // Dispatch skips a task while its saga row exists, so the task a run reopens is dispatched again after the saga has ended.
    // The delay covers the commit of the saga's deletion: the messaging setup has no auto-applied transactions or durable outbox
    // on sending endpoints, so nothing orders a message sent from the handler after that commit. A timeout does not re-dispatch (a run
    // that always times out would loop); the next scheduled or manual dispatch picks the task up.
    private static readonly TimeSpan RedispatchDelay = TimeSpan.FromSeconds(5);

    public string Id { get; set; } = "";

    public string AgentId { get; set; } = "";

    public int? PbiId { get; set; }

    public Guid Attempt { get; set; }

    public DateTimeOffset? AcceptedAt { get; set; }

    public static (AgentRunSaga, OutgoingMessages) Start(AgentRunRequested message, IOptions<RunnerOptions> options)
    {
        var saga = new AgentRunSaga { Id = message.TaskId, AgentId = message.AgentId, PbiId = message.PbiId, Attempt = Guid.NewGuid() };
        var messages = new OutgoingMessages { new StartAgentRun(message.TaskId) };

        messages.Delay(new AgentRunTimedOut(message.TaskId, saga.Attempt), TimeSpan.FromMinutes(message.TimeoutMinutes) + options.Value.TimeoutMargin);

        return (saga, messages);
    }

    // A runner that is busy, or not up (restarting), is asked again later; the timeout is the backstop.
    public async Task<OutgoingMessages> Handle(StartAgentRun message, IRunnerClient runner, IOptions<RunnerOptions> options, ILogger<AgentRunSaga> logger, CancellationToken cancellation)
    {
        var answer = await AnswerAsync(runner, logger, cancellation);

        if (answer == RunnerAnswer.Accepted)
        {
            AcceptedAt = DateTimeOffset.UtcNow;
            logger.LogInformation("run {Task}: the runner started {Agent}", Id, AgentId);

            return [];
        }

        return [message.DelayedFor(options.Value.BusyRetry)];
    }

    public async Task<OutgoingMessages> Handle(AgentRunCompleted message, PowerLoomDbContext db, IMessageBus bus, FlowAdvancer flows, AgentConfigReader agents, ILogger<AgentRunSaga> logger, CancellationToken cancellation)
    {
        // No hand-on: agents create the next tasks themselves (create_task; user decision 2026-10-13). A task of a flow
        // execution is the exception: the flow engine creates what the flow says follows it (PowerLoom Flow phase 2).
        logger.LogInformation("run {Task}: {Agent} ended with {Outcome}{Error}", Id, AgentId, message.Outcome, message.Error is null ? "" : $" ({message.Error})");
        await PbiChanges.PublishItemAsync(db, bus, PbiId, Id, Actor, cancellation);

        var task = await db.LocalItems.AsNoTracking().SingleOrDefaultAsync(item => item.Id == Id, cancellation);

        if (task is not null)
            await flows.AdvanceForTaskAsync(task, cancellation);

        MarkCompleted();

        return await DispatchAgainAsync(task, agents, cancellation);
    }

    public async Task Handle(AgentRunTimedOut message, PowerLoomDbContext db, IMessageBus bus, ILogger<AgentRunSaga> logger, CancellationToken cancellation)
    {
        if (message.Attempt != Attempt)
            return;

        var reason = AcceptedAt is null ? "the runner never accepted the task" : $"no answer from the runner since {AcceptedAt:u}";

        await TaskClaims.ReleaseAsync(db, Id, $"Timed out: {reason}", Actor, cancellation);
        await db.AgentRuns.Where(run => run.ItemId == Id && run.EndedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(run => run.Outcome, RunOutcome.Timeout).SetProperty(run => run.Error, reason).SetProperty(run => run.EndedAt, DateTime.UtcNow), cancellation);
        logger.LogWarning("run {Task}: timed out ({Reason}); the task is open again", Id, reason);
        await PbiChanges.PublishItemAsync(db, bus, PbiId, Id, Actor, cancellation);
        MarkCompleted();
    }

    // The task's current assignee, not this saga's agent: a flow may have reassigned the task meanwhile. A task for any agent of its
    // kind goes to the agents that handle the kind.
    private static async Task<OutgoingMessages> DispatchAgainAsync(LocalItem? task, AgentConfigReader agents, CancellationToken cancellation)
    {
        var messages = new OutgoingMessages();

        if (task is not { Status: ItemStatus.Open })
            return messages;

        foreach (var agentId in await AssigneeAgentsAsync(task, agents, cancellation))
            messages.Add(new DispatchAgent(agentId).DelayedFor(RedispatchDelay));

        return messages;
    }

    private static async Task<IEnumerable<string>> AssigneeAgentsAsync(LocalItem task, AgentConfigReader agents, CancellationToken cancellation)
    {
        var agentId = AgentStages.AgentIdOf(task.Assignee);

        if (agentId is null)
            return [];

        if (agentId != AgentStages.AnyAgentId)
            return [agentId];

        return (await agents.ListAsync(cancellation)).Where(agent => agent.Handles.Contains(task.Kind)).Select(agent => agent.Id);
    }

    // A callback or timeout after the saga ended (the runner answered after the timeout, or was restarted and recovered
    // the task itself): nothing to do.
    public static void NotFound(AgentRunCompleted message, ILogger<AgentRunSaga> logger)
    {
        logger.LogWarning("run {Task}: completed ({Outcome}) but no run is open for it", message.TaskId, message.Outcome);
    }

    public static void NotFound(AgentRunTimedOut message)
    {
    }

    public static void NotFound(StartAgentRun message)
    {
    }

    private async Task<RunnerAnswer> AnswerAsync(IRunnerClient runner, ILogger<AgentRunSaga> logger, CancellationToken cancellation)
    {
        try
        {
            return await runner.StartAsync(new RunnerRequest(Id, AgentId, PbiId), cancellation);
        }
        catch (HttpRequestException error)
        {
            logger.LogWarning("run {Task}: the runner is not reachable ({Error}); asking again later", Id, error.Message);

            return RunnerAnswer.Busy;
        }
    }

}
