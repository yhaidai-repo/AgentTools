using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.AdoIntegration.Features.SyncPbis;
using PowerLoom.Contracts;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Ado;

// `ado.newPbi` (user decision 2026-11-09): a new PBI from the sync or the mail import, assigned or not, replaces its automatic
// Prepare when Flow handles the ADO sync.
[Collection(PowerLoomCollection.Name)]
public sealed class NewPbiTriggersTests(PowerLoomHost host)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task The_first_run_seeds_the_PBIs_there_are_and_only_a_PBI_that_came_later_is_raised_once_but_never_a_bug_or_a_child_item()
    {
        await SeedPbiAsync(54001, "Product Backlog Item");
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");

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
            await SyncHandlerChoice.ResetAsync(host);
            await ForgetAsync(54001, 54002, 54003, 54004, 54005);
        }
    }

    [Fact]
    public async Task The_first_mail_import_in_Flow_mode_is_raised_not_seeded_and_a_run_of_Management_makes_the_switch_back_seed_again()
    {
        await SeedPbiAsync(54011, "Product Backlog Item");
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");

        try
        {
            var imported = await TrackAsync(async (scope, _) =>
            {
                await SeedPbiAsync(54012, "Product Backlog Item");
                await scope.ServiceProvider.GetRequiredService<NewPbiTriggers>().RaiseAsync(PowerLoomHost.Vault, [54012], CancellationToken.None);
            });

            // The import's own PBI is not swallowed by the first run's seed; the older one is seeded.
            Assert.Equal(["54012"], imported.Sent.MessagesOf<SyncTriggerRaised>().Where(message => message.Trigger == FlowTriggers.NewPbi).Select(message => message.SubjectKey));
            Assert.Equal(FlowTriggerOutcomes.Seeded, await OutcomeAsync("54011"));

            await SyncHandlerChoice.SetAsync(host, "ado", "management");
            await RunAsync();

            using var scope = host.Host.Services.CreateScope();

            Assert.Null(await VaultSettings.ReadRawAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), PowerLoomHost.Vault, NewPbiTriggers.SeededSetting, CancellationToken.None));
        }
        finally
        {
            await SyncHandlerChoice.ResetAsync(host);
            await ForgetAsync(54011, 54012);
        }
    }

    [Fact]
    public async Task A_new_ADO_task_under_a_child_item_runs_on_the_top_level_PBI()
    {
        await SeedPbiAsync(54021, "Product Backlog Item");
        await SeedPbiAsync(54022, "Product Backlog Item", parent: 54021);
        await SyncHandlerChoice.SetAsync(host, "ado", "flow");

        try
        {
            var client = host.Host.Services.GetRequiredService<PowerLoom.Api.Tests.Probes.FakeAdoClientFactory>().Client;

            // The first run seeds (nothing); the next one raises the Task that is new.
            await TrackAsync((scope, _) => scope.ServiceProvider.GetRequiredService<NewTaskTriggers>().RunAsync(PowerLoomHost.Vault, [], client, CancellationToken.None));

            var next = await TrackAsync((scope, _) => scope.ServiceProvider.GetRequiredService<NewTaskTriggers>().RunAsync(PowerLoomHost.Vault, [new PowerLoom.AdoIntegration.Features.SyncPbis.Models.SprintTask(54023, 54022, "A task")], client, CancellationToken.None));
            var raised = Assert.Single(next.Sent.MessagesOf<SyncTriggerRaised>(), message => message.Trigger == FlowTriggers.NewTask);

            Assert.Equal(("54023", 54021), (raised.SubjectKey, raised.Payload.PbiId));
        }
        finally
        {
            await SyncHandlerChoice.ResetAsync(host);
            await ForgetAsync(54021, 54022);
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

        await db.FlowTriggerEvents.Where(row => row.Vault == PowerLoomHost.Vault && (row.Trigger == FlowTriggers.NewPbi || row.Trigger == FlowTriggers.NewTask)).ExecuteDeleteAsync();
        await SyncHandlerChoice.ForgetPbisAsync(host, ids);
    }
}
