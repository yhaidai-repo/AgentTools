using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Tasks;

// The data and calls the single-write-API status endpoint tests share: one PBI with its agent tasks, a run of one of them, and
// the rows to read back. A call waits for the PBI changes it publishes, so none spills into the next test's tracking.
public sealed class StatusEndpointSeed(PowerLoomHost host, int adoId)
{
    public string Id(string number) => $"AT-{adoId}-{number}";

    public async Task SeedPbiAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = adoId, Vault = PowerLoomHost.Vault, Type = "Product Backlog Item", Title = "Status PBI", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.InProgress, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    public async Task AddTaskAsync(string number, ItemStatus status, string heldBy = "[]", string? data = null, int attempts = 0)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = Id(number), Kind = ItemKinds.Research, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Research", Status = status, Assignee = "agent:research", HeldBy = heldBy, Data = data, Attempts = attempts });
        await db.SaveChangesAsync();
    }

    // An open item of the person: once no agent runs on the PBI, the PBI waits for them (the follow-up the tests look for).
    public async Task AddOpenQuestionAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.LocalItems.Add(new LocalItem { Id = $"Q-{adoId}-001", Kind = ItemKinds.Human, PbiId = adoId, Vault = PowerLoomHost.Vault, Title = "Check", Status = ItemStatus.Open, Assignee = "human", HeldBy = "[]" });
        await db.SaveChangesAsync();
    }

    public async Task SetStatusAsync(string number, ItemStatus status)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.LocalItems.Where(item => item.Id == Id(number)).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, status));
    }

    public async Task<long> AddRunAsync(string number, RunOutcome outcome = RunOutcome.Running)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var run = new AgentRun { PbiId = adoId, ItemId = Id(number), Stage = "research", Outcome = outcome, StartedAt = DateTime.UtcNow };

        db.AgentRuns.Add(run);
        await db.SaveChangesAsync();

        return run.Id;
    }

    public async Task<TResult> PostAsync<TResult>(string url, object body)
    {
        TResult? result = default;

        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => result = await host.Host.PostJson(body, url).Receive<TResult>()));

        return result!;
    }

    public async Task<LocalItem> LoadTaskAsync(string number)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == Id(number));
    }

    public async Task<List<StatusHistory>> HistoryAsync(string itemId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.Item && row.EntityId == itemId).OrderBy(row => row.Id).ToListAsync();
    }

    public async Task<PipelineStatus> PbiStatusAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().WorkItems.AsNoTracking().SingleAsync(row => row.AdoId == adoId)).PipelineStatus;
    }

    // The PBI's own status history: the endpoints write none (the run's end recalculates the PBI as `dispatch`), so a test that
    // finds a row by another actor has found a second recalculation.
    public async Task<List<string>> PbiHistoryActorsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().StatusHistories.AsNoTracking().Where(row => row.EntityKind == EntityKind.Pbi && row.EntityId == adoId.ToString()).Select(row => row.Actor).ToListAsync();
    }

    public async Task<string?> RunOutputsAsync(long runId)
    {
        using var scope = host.Host.Services.CreateScope();

        return (await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AgentRuns.AsNoTracking().SingleAsync(run => run.Id == runId)).Outputs;
    }
}
