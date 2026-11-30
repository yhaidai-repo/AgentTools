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
using Wolverine.ErrorHandling;
using Wolverine.Runtime.Handlers;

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
    // that always times out would loop); the next scheduled or manual dispatch picks the task up. A task with failed attempts
    // waits longer (RetryBackoff).
    public static readonly TimeSpan RedispatchDelay = TimeSpan.FromSeconds(5);

    // The saga's messages run on different queues (the runner queue, the timeout's and the callback's), so two of them can update
    // the row at once and one fails the version check. Run again, it loads the row as the other left it.
    private static readonly TimeSpan[] ConcurrencyRetries = [TimeSpan.FromMilliseconds(50), TimeSpan.FromMilliseconds(200), TimeSpan.FromMilliseconds(500), TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(2)];

    public string Id { get; set; } = "";

    public string AgentId { get; set; } = "";

    public int? PbiId { get; set; }

    public Guid Attempt { get; set; }

    public DateTimeOffset? AcceptedAt { get; set; }

    private bool IsOpen => Attempt != Guid.Empty;

    // Wolverine loads the task's row first and passes a new saga when there is none, so a request while the run is open reaches the
    // open saga instead of failing the insert on the duplicate key.
    public OutgoingMessages StartOrHandle(AgentRunRequested message, IOptions<RunnerOptions> options, ILogger<AgentRunSaga> logger)
    {
        return IsOpen ? IgnoreRepeat(message, logger) : Begin(message, options);
    }

    private OutgoingMessages Begin(AgentRunRequested message, IOptions<RunnerOptions> options)
    {
        Id = message.TaskId;
        AgentId = message.AgentId;
        PbiId = message.PbiId;
        Attempt = Guid.NewGuid();

        var messages = new OutgoingMessages { new StartAgentRun(message.TaskId) };

        messages.Delay(new AgentRunTimedOut(message.TaskId, Attempt), TimeSpan.FromMinutes(message.TimeoutMinutes) + options.Value.TimeoutMargin);

        return messages;
    }

    // Requested again while this run is open: the run keeps its one timeout, and nothing is started or scheduled a second time.
    private OutgoingMessages IgnoreRepeat(AgentRunRequested message, ILogger<AgentRunSaga> logger)
    {
        logger.LogWarning("run {Task}: requested again for {Agent} while its run is open; the open run goes on", Id, message.AgentId);

        return [];
    }

    // A message that still clashes after the retries goes to the dead letters as before: it is a real failure, worth seeing.
    public static void Configure(HandlerChain chain)
    {
        chain.OnException<SagaConcurrencyException>().RetryWithCooldown(ConcurrencyRetries);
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
        // No hand-on: agents create the next tasks themselves (task_create; user decision 2026-10-13). A task of a flow
        // execution is the exception: the flow engine creates what the flow says follows it (PowerLoom Flow phase 2).
        logger.LogInformation("run {Task}: {Agent} ended with {Outcome}{Error}", Id, AgentId, message.Outcome, message.Error is null ? "" : $" ({message.Error})");

        if (message.IsRunnerFailure)
        {
            await FailedRunEnding.EndAsync(db, agents, Id, AgentId, message.Error, logger, cancellation);
        }

        await PbiChanges.PublishItemAsync(db, bus, PbiId, Id, Actor, cancellation);

        var task = await db.LocalItems.AsNoTracking().SingleOrDefaultAsync(item => item.Id == Id, cancellation);

        if (task is not null)
            await flows.AdvanceForTaskAsync(task, cancellation);

        MarkCompleted();

        // A task the runner handed back unstarted waits for the next scheduled or manual dispatch. The runner checks the provider of
        // the task's own model, the dispatch only the agent's, so starting it again at once would loop while that limit holds.
        if (message.IsStartRefused)
        {
            return [];
        }

        return await DispatchAgainAsync(task, db, agents, cancellation);
    }

    public async Task Handle(AgentRunTimeoutDue message, PowerLoomDbContext db, IMessageBus bus, ILogger<AgentRunSaga> logger, CancellationToken cancellation)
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

    private async Task<OutgoingMessages> DispatchAgainAsync(LocalItem? task, PowerLoomDbContext db, AgentConfigReader agents, CancellationToken cancellation)
    {
        var messages = new OutgoingMessages();
        var reopenedAgents = await ReopenedTaskAgentsAsync(task, agents, cancellation);

        foreach (var agentId in reopenedAgents)
            messages.Add(new DispatchAgent(agentId).DelayedFor(task!.Attempts > 0 ? RetryBackoff.DelayAfter(task.Attempts) : RedispatchDelay));

        if (!reopenedAgents.Contains(AgentId) && await HasTaskHeldForReservationAsync(db, agents, cancellation))
            messages.Add(new DispatchAgent(AgentId).DelayedFor(RedispatchDelay));

        return messages;
    }

    private static async Task<List<string>> ReopenedTaskAgentsAsync(LocalItem? task, AgentConfigReader agents, CancellationToken cancellation)
    {
        if (task is not { Status: ItemStatus.Open })
            return [];

        return (await TaskAssigneeAgents.OfAsync(task, agents, cancellation)).ToList();
    }

    // This run's reservation of the agent's daily budget is released now, so a task the runner refused while it was held can start. A
    // task held because the spend itself reached the budget has another reason and is not asked again until the next day.
    private async Task<bool> HasTaskHeldForReservationAsync(PowerLoomDbContext db, AgentConfigReader agents, CancellationToken cancellation)
    {
        var agent = await agents.ReadAsync(AgentId, cancellation);

        return agent is not null && await OpenAgentTasks.AnyHeldForReservationAsync(db, agent.Id, agent.Handles, cancellation);
    }

    // A callback or timeout after the saga ended (the runner answered after the timeout, or was restarted and recovered
    // the task itself): nothing to do.
    public static void NotFound(AgentRunCompleted message, ILogger<AgentRunSaga> logger)
    {
        logger.LogWarning("run {Task}: completed ({Outcome}) but no run is open for it", message.TaskId, message.Outcome);
    }

    public static void NotFound(AgentRunTimeoutDue message)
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
