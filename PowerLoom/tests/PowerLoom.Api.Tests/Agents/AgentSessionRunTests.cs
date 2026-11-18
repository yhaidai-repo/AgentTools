using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;

namespace PowerLoom.Api.Tests.Agents;

// An agent session is a run of its own whose parent is the run of the agent that asked (agent_run.parent_run_id). The database is
// at the latest migration; each test works in a transaction that is rolled back.
[Collection(PowerLoomCollection.Name)]
public sealed class AgentSessionRunTests(PowerLoomHost host)
{
    [Fact]
    public async Task An_agent_session_run_names_the_run_that_asked_and_is_listed_under_it()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var asker = new AgentRun { Stage = "coordinator", Outcome = RunOutcome.Running, StartedAt = DateTime.UtcNow };

        db.AgentRuns.Add(asker);
        await db.SaveChangesAsync();

        var first = new AgentRun { Stage = "reviewer", Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow, ParentRunId = asker.Id };

        db.AgentRuns.Add(first);
        await db.SaveChangesAsync();

        var followUp = new AgentRun { Stage = "reviewer", Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow, ParentRunId = asker.Id, ContinuesRunId = first.Id };

        db.AgentRuns.Add(followUp);
        await db.SaveChangesAsync();

        var sessionRuns = await db.AgentRuns.AsNoTracking().Where(run => run.ParentRunId == asker.Id).OrderBy(run => run.Id).Select(run => run.Id).ToListAsync();

        Assert.Equal([first.Id, followUp.Id], sessionRuns);
        Assert.Null((await db.AgentRuns.AsNoTracking().SingleAsync(run => run.Id == asker.Id)).ParentRunId);
        await transaction.RollbackAsync();
    }

    [Fact]
    public async Task Deleting_the_run_that_asked_deletes_its_agent_sessions_with_it()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var asker = new AgentRun { Stage = "coordinator", Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow };

        db.AgentRuns.Add(asker);
        await db.SaveChangesAsync();
        db.AgentRuns.Add(new AgentRun { Stage = "reviewer", Outcome = RunOutcome.Success, StartedAt = DateTime.UtcNow, ParentRunId = asker.Id });
        await db.SaveChangesAsync();

        await db.AgentRuns.Where(run => run.Id == asker.Id).ExecuteDeleteAsync();

        Assert.Equal(0, await db.AgentRuns.CountAsync(run => run.ParentRunId == asker.Id));
        await transaction.RollbackAsync();
    }
}
