using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

// An estimate an agent records on a task without a PBI is kept under the task, one row per run, like a PBI's.
[Collection(PowerLoomCollection.Name)]
public sealed class TaskEstimateTests(PowerLoomHost host)
{
    private const string TaskId = "RT-EST-001";

    [Fact]
    public async Task A_task_keeps_every_estimate_and_loses_them_with_itself()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = TaskId, Kind = ItemKinds.Refinement, Vault = PowerLoomHost.Vault, Title = "Refine the export", Status = ItemStatus.Open, Assignee = "agent:*", HeldBy = "[]" });
        db.TaskEstimates.Add(new TaskEstimate { TaskId = TaskId, Agent = "better-refinement", HumanHours = 6, AgentHours = 1.5m, Complexity = 3, Confidence = "medium", Basis = "One report column", CreatedAt = DateTime.UtcNow.AddMinutes(-5) });
        db.TaskEstimates.Add(new TaskEstimate { TaskId = TaskId, Agent = "better-refinement", HumanHours = 8, AgentHours = 2, Basis = "The export also needs a header", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        var latest = await db.TaskEstimates.AsNoTracking().Where(estimate => estimate.TaskId == TaskId).OrderByDescending(estimate => estimate.CreatedAt).FirstAsync();
        var count = await db.TaskEstimates.CountAsync(estimate => estimate.TaskId == TaskId);

        Assert.Equal((8m, 2m, (short?)null, "The export also needs a header"), (latest.HumanHours, latest.AgentHours, latest.Complexity, latest.Basis));
        Assert.Equal(2, count);

        await db.LocalItems.Where(item => item.Id == TaskId).ExecuteDeleteAsync();

        Assert.Equal(0, await db.TaskEstimates.CountAsync(estimate => estimate.TaskId == TaskId));
    }
}
