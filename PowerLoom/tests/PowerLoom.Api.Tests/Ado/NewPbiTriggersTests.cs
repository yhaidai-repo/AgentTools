using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Contracts;
using PowerLoom.Domain.Pbis;
using PowerLoom.Domain.Pbis.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Ado;

// `ado.newPbi` (user decisions 2026-11-09, 2026-11-11): the one trigger for new work. A new PBI from the sync or the mail import fires
// once as it comes into scope; the syncs always publish it and queue no Prepare. A PBI PowerLoom created itself never fires it.
[Collection(PowerLoomCollection.Name)]
public sealed class NewPbiTriggersTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task The_first_run_seeds_the_PBIs_there_are_and_only_a_PBI_that_came_later_is_raised_once_but_never_a_bug_or_a_child_item()
    {
        await SyncTestState.ResetAsync(host);
        await SeedPbiAsync(54001, "Product Backlog Item");

        try
        {
            var seeding = await RunAsync();

            await SeedPbiAsync(54002, "Product Backlog Item");
            await SeedPbiAsync(54003, "Task");
            await SeedPbiAsync(54004, "Product Backlog Item", parent: 54001);
            await SeedPbiAsync(54005, "Product Backlog Item");
            await SeedBugRowAsync(54005, 54001);

            var next = await RunAsync();
            var again = await RunAsync();
            var raised = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewPbi);

            Assert.DoesNotContain(seeding.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewPbi);
            Assert.Equal(("54002", 54002, "PBI 54002"), (raised.SubjectKey, raised.Payload.PbiId, raised.Payload.Title));
            Assert.DoesNotContain(again.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewPbi);
            Assert.Equal(FlowTriggerOutcomes.Seeded, await OutcomeAsync("54001"));
            Assert.Null(await OutcomeAsync("54003"));
            Assert.Null(await OutcomeAsync("54004"));
            Assert.Null(await OutcomeAsync("54005"));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
            await ForgetAsync(54001, 54002, 54003, 54004, 54005);
        }
    }

    [Fact]
    public async Task The_first_mail_import_is_raised_not_seeded()
    {
        await SyncTestState.ResetAsync(host);
        await SeedPbiAsync(54011, "Product Backlog Item");

        try
        {
            IReadOnlyCollection<int> published = [];
            var imported = await TrackAsync(async (scope, _) =>
            {
                await SeedPbiAsync(54012, "Product Backlog Item");
                published = await scope.ServiceProvider.GetRequiredService<NewPbiTriggers>().RaiseAsync(PowerLoomHost.Vault, [54012], CancellationToken.None);
            });

            // The import's own PBI is not swallowed by the first run's seed; the older one is seeded.
            Assert.Equal(["54012"], imported.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.NewPbi).Select(message => message.SubjectKey));
            Assert.Equal(FlowTriggerOutcomes.Seeded, await OutcomeAsync("54011"));
            Assert.Equal([54012], published);

            // Raised again once the event is recorded: nothing is published, so the import does not report it as raised.
            using var scope = host.Host.Services.CreateScope();

            Assert.Empty(await scope.ServiceProvider.GetRequiredService<NewPbiTriggers>().RaiseAsync(PowerLoomHost.Vault, [54012], CancellationToken.None));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
            await ForgetAsync(54011, 54012);
        }
    }

    [Fact]
    public async Task A_PBI_PowerLoom_created_itself_never_raises_the_trigger_but_the_next_ADO_PBI_still_does()
    {
        await SyncTestState.ResetAsync(host);
        await SeedPbiAsync(54021, "Product Backlog Item");

        try
        {
            await RunAsync();

            var localId = await CreateLocalPbiAsync("Created in PowerLoom", "Product Backlog Item", null);
            var localBug = await CreateLocalPbiAsync("Reported in PowerLoom", "Bug", 54021);

            await SeedPbiAsync(54022, "Product Backlog Item");

            var next = await RunAsync();
            var raised = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewPbi);

            Assert.Equal("54022", raised.SubjectKey);
            Assert.Null(await OutcomeAsync(localId.ToString()));
            Assert.Null(await OutcomeAsync(localBug.ToString()));
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
            await ForgetLocalPbisAsync();
            await ForgetAsync(54021, 54022);
        }
    }

    [Fact]
    public async Task The_mail_import_never_raises_a_PBI_that_is_local()
    {
        await SyncTestState.ResetAsync(host);

        try
        {
            await RunAsync();

            var localId = await CreateLocalPbiAsync("Created in PowerLoom", "Product Backlog Item", null);
            var imported = await TrackAsync((scope, _) => scope.ServiceProvider.GetRequiredService<NewPbiTriggers>().RaiseAsync(PowerLoomHost.Vault, [localId], CancellationToken.None));

            Assert.DoesNotContain(imported.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewPbi);
        }
        finally
        {
            await SyncTestState.ResetAsync(host);
            await ForgetLocalPbisAsync();
        }
    }

    private Task<ITrackedSession> RunAsync() => TrackAsync((scope, _) => scope.ServiceProvider.GetRequiredService<NewPbiTriggers>().RunAsync(PowerLoomHost.Vault, CancellationToken.None));

    private Task<ITrackedSession> TrackAsync(Func<IServiceScope, IMessageContext, Task> action)
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async context =>
        {
            using var scope = host.Host.Services.CreateScope();

            await action(scope, context);
        }));
    }

    private async Task SeedPbiAsync(int id, string type, int? parent = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.WorkItems.Add(new WorkItem { AdoId = id, Vault = PowerLoomHost.Vault, ParentId = parent, Type = type, Title = $"PBI {id}", AdoState = "New", Rev = 1, ContentHash = "h", Skills = "[]", ConfluencePages = "[]", PipelineStatus = PipelineStatus.New, SyncedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
    }

    private async Task<int> CreateLocalPbiAsync(string title, string type, int? parent)
    {
        using var scope = host.Host.Services.CreateScope();

        return await LocalPbis.CreateAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), "human", new NewPbi(PowerLoomHost.Vault, title, type, 2, null, null, parent), CancellationToken.None);
    }

    private async Task ForgetLocalPbisAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.WorkItems.Where(item => item.Source == WorkItemSource.Local && item.Vault == PowerLoomHost.Vault && (item.Title == "Created in PowerLoom" || item.Title == "Reported in PowerLoom")).ExecuteDeleteAsync();
    }

    private async Task SeedBugRowAsync(int bugId, int parent)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        db.Bugs.Add(new Bug { WorkItemId = bugId, PbiId = parent, ReportedBy = "sync", FoundIn = PipelineStatus.New, Source = BugSource.Ado });
        await db.SaveChangesAsync();
    }

    private async Task<string?> OutcomeAsync(string key)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.AsNoTracking().Where(row => row.Vault == PowerLoomHost.Vault && row.Trigger == FlowTriggers.NewPbi && row.SubjectKey == key).Select(row => row.Outcome).SingleOrDefaultAsync();
    }

    private async Task ForgetAsync(params int[] ids)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.FlowTriggerEvents.Where(row => row.Vault == PowerLoomHost.Vault && row.Trigger == FlowTriggers.NewPbi).ExecuteDeleteAsync();
        await SyncTestState.ForgetPbisAsync(host, ids);
    }
}
