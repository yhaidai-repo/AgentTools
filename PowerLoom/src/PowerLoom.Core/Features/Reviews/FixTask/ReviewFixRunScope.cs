using Microsoft.EntityFrameworkCore;
using PowerLoom.Contracts;
using PowerLoom.Domain.Tasks;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Coordinator;
using PowerLoom.Features.Flows.Coordinator.Models;
using PowerLoom.Features.Flows.Engine;
using PowerLoom.Features.Reviews.FixTask.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Items;
using System.Text.Json;

namespace PowerLoom.Features.Reviews.FixTask;

// Where a flow Coordinator's run may start a review's fix task (review_fix; user decision 2026-11-30): for its own running orchestrated
// execution, and only for a review of that execution's vault and PBI (the pull request links it) or work branch (the pull request's source
// branch). In an Ask flow also only once a person approved the fix agent for the execution, as the runner asks before it calls (the same gate
// here, so a call that skips the runner meets it too). Read from stored data, never from what the run says. A refusal says why.
public sealed class ReviewFixRunScope(PowerLoomDbContext db)
{
    public async Task<Outcome<ReviewFixRunTarget>> OfRunAsync(long runId, ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var scope = await CoordinatorScope.OfOrchestratedRunAsync(db, runId, cancellation);

        if (!scope.Ok)
            return Outcome<ReviewFixRunTarget>.Failure(scope.Problem!);

        var execution = scope.Value!;

        if (pr.Vault != execution.Vault || !await BelongsAsync(execution, pr, cancellation))
            return Outcome<ReviewFixRunTarget>.Failure(Problem.Forbidden($"Pull request {pr.Id} is no review of this flow execution's PBI or work branch: a Coordinator starts a fix task only for those."));

        var definition = await db.FlowExecutions.AsNoTracking().Where(row => row.Id == execution.ExecutionId).Select(row => row.Definition).SingleAsync(cancellation);
        var graph = FlowGraph.Of(FlowJson.Parse(definition));
        var agentId = FixAgentOf(graph);

        if (agentId is null)
            return Outcome<ReviewFixRunTarget>.Failure(Problem.Conflict("No agent node of this flow takes fix tasks, so the Coordinator has no worker to give the review's fix task to: add a fix node that the entry calls."));

        var unapproved = await UnapprovedProblemAsync(execution, graph, agentId, cancellation);

        return unapproved is null ? Outcome<ReviewFixRunTarget>.Success(new ReviewFixRunTarget(execution, runId, agentId)) : Outcome<ReviewFixRunTarget>.Failure(unapproved);
    }

    // The nearest node of the flow that handles fix tasks and the entry may call: the fix task is its worker task, never one for any agent.
    private static string? FixAgentOf(FlowGraph graph)
    {
        var entry = graph.StartNodes.FirstOrDefault();

        return entry is null ? null : graph.PermissionsFrom(entry.Id).Select(permission => permission.Node).FirstOrDefault(node => node.Kind == ItemKinds.Fix)?.Agent;
    }

    // One read: the execution's PBI (its entry task's) and that PBI's work branch.
    private async Task<bool> BelongsAsync(CoordinatedExecution execution, ReviewFixPullRequest pr, CancellationToken cancellation)
    {
        var entry = await db.LocalItems.AsNoTracking()
            .Where(item => item.Id == execution.EntryTaskId)
            .Select(item => new { item.PbiId, Branch = db.WorkItems.Where(row => row.AdoId == item.PbiId).Select(row => row.WorkBranch).FirstOrDefault() })
            .SingleOrDefaultAsync(cancellation);

        if (entry?.PbiId is null)
            return false;

        var linked = JsonSerializer.Deserialize<List<int>>(pr.WorkItemIds) ?? [];

        return linked.Contains(entry.PbiId.Value) || (entry.Branch is not null && ReviewFixNote.BranchName(pr.SourceRef) == ReviewFixNote.BranchName(entry.Branch));
    }

    // An Ask flow's person approves each worker once per execution (the worker approval question the runner asks); an Auto flow asks nobody.
    private async Task<Problem?> UnapprovedProblemAsync(CoordinatedExecution execution, FlowGraph graph, string fixAgent, CancellationToken cancellation)
    {
        var entry = graph.StartNodes.FirstOrDefault();

        if (graph.Approval == RunConfigs.Auto || entry is null)
            return null;

        var approved = await ApprovedAsync(execution.ExecutionId, entry.Id, fixAgent, cancellation);

        return approved ? null : Problem.Conflict("This flow asks a person before its Coordinator calls an agent: the person has not approved the agent that takes fix tasks for this execution yet.");
    }

    private async Task<bool> ApprovedAsync(string executionId, string entryNodeId, string fixAgent, CancellationToken cancellation)
    {
        var found = await db.Database.SqlQuery<int>($"""
            select 1 as "Value" from local_item
            where flow_execution_id = {executionId} and kind = 'question' and assignee = 'human' and status = 'answered'
              and data->'workerApproval'->>'executionId' = {executionId} and data->'workerApproval'->>'nodeId' = {entryNodeId}
              and data->'workerApproval'->>'workerId' = {fixAgent}
              and data->'answer'->>'by' = 'human' and data->'answer'->'values'->>'decision' = 'Approve'
            limit 1
            """).ToListAsync(cancellation);

        return found.Count > 0;
    }
}
