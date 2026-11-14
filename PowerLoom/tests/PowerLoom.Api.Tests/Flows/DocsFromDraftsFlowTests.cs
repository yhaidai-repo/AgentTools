using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PowerLoom.Api.Tests.Probes;
using PowerLoom.Contracts;
using PowerLoom.Features.Drafts;
using PowerLoom.Features.Flows;
using PowerLoom.Features.Flows.Models;
using PowerLoom.Features.Vaults.Add.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Flows;

// The "Docs from drafts" system flow (plan AI): made once per vault, on vault add and by the draft scan; never brought back.
[Collection(PowerLoomCollection.Name)]
public sealed class DocsFromDraftsFlowTests(PowerLoomHost host) : IAsyncLifetime
{
    private const string Agent = "tech-writer";
    private const string AddedVault = "docs-flow-vault";
    private const string OwnFlowName = "My draft flow";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private string? _previousAgent;

    public async Task InitializeAsync()
    {
        _previousAgent = await AgentDefinitionAsync();
        await ConfigureAgentAsync(true);
        await ForgetAsync();
    }

    public async Task DisposeAsync()
    {
        await ForgetAsync();
        await RemoveAddedVaultAsync();
        await RestoreAgentAsync();
    }

    [Fact]
    public async Task A_new_vault_gets_the_flow_with_one_Tech_writer_node_the_New_draft_trigger_and_auto_approval()
    {
        await host.Host.PostJson(new AddVaultRequest($"{PowerLoomHost.HostRoot}/{AddedVault}"), "/api/vaults").Receive<AddedVault>();

        var flow = Assert.Single(await FlowsOfAsync(AddedVault));
        var node = Assert.Single(FlowJson.Parse(flow.Definition).Nodes);

        Assert.Equal((DocsFromDraftsFlow.Name, FlowTriggers.NewDraft, "auto"), (flow.Name, flow.Trigger, flow.Approval));
        Assert.Equal((Agent, "docs", "agent"), (node.Agent, node.Kind, node.Type));
        Assert.True(await IsSeededAsync(AddedVault));
    }

    [Fact]
    public async Task A_vault_that_exists_gets_it_once_and_a_deleted_flow_is_not_made_again()
    {
        await EnsureAsync();
        await EnsureAsync();

        var flow = Assert.Single(await FlowsOfAsync(PowerLoomHost.Vault));

        await DeleteFlowAsync(flow.Id);
        await EnsureAsync();

        Assert.Empty(await FlowsOfAsync(PowerLoomHost.Vault));
        Assert.True(await IsSeededAsync(PowerLoomHost.Vault));
    }

    [Fact]
    public async Task The_draft_scan_makes_it_for_a_vault_without_the_marker_once_and_never_again_after_it_is_deleted()
    {
        await ScanAsync();
        await ScanAsync();

        var flow = Assert.Single(await FlowsOfAsync(PowerLoomHost.Vault));

        await DeleteFlowAsync(flow.Id);
        await ScanAsync();

        Assert.Empty(await FlowsOfAsync(PowerLoomHost.Vault));
    }

    [Fact]
    public async Task Two_saves_at_the_same_time_leave_one_flow_and_neither_fails()
    {
        await Task.WhenAll(EnsureAsync(), EnsureAsync(), EnsureAsync());

        Assert.Single(await FlowsOfAsync(PowerLoomHost.Vault));
        Assert.True(await IsSeededAsync(PowerLoomHost.Vault));
    }

    [Fact]
    public async Task A_vault_that_has_a_New_draft_flow_already_gets_none_and_is_marked_so_deleting_that_one_makes_none()
    {
        var own = await SaveOwnFlowAsync(OwnFlowName, FlowTriggers.NewDraft);

        await EnsureAsync();

        Assert.Equal([own], (await FlowsOfAsync(PowerLoomHost.Vault)).Select(flow => flow.Id));
        Assert.True(await IsSeededAsync(PowerLoomHost.Vault));

        await DeleteFlowAsync(own);
        await EnsureAsync();

        Assert.Empty(await FlowsOfAsync(PowerLoomHost.Vault));
    }

    [Fact]
    public async Task A_flow_that_already_has_the_name_is_left_alone()
    {
        var own = await SaveOwnFlowAsync(DocsFromDraftsFlow.Name, null);

        await EnsureAsync();

        Assert.Equal([(own, (string?)null)], (await FlowsOfAsync(PowerLoomHost.Vault)).Select(flow => (flow.Id, flow.Trigger)));
    }

    [Fact]
    public async Task While_the_Tech_writer_is_not_configured_nothing_is_made_or_marked_and_the_next_try_makes_it()
    {
        await ConfigureAgentAsync(false);
        await EnsureAsync();

        Assert.Empty(await FlowsOfAsync(PowerLoomHost.Vault));
        Assert.False(await IsSeededAsync(PowerLoomHost.Vault));

        await ConfigureAgentAsync(true);
        await EnsureAsync();

        Assert.Single(await FlowsOfAsync(PowerLoomHost.Vault));
        Assert.True(await IsSeededAsync(PowerLoomHost.Vault));
    }

    // The draft scan tries every 10 minutes; the warning that the save was refused says so once per vault, not at every scan.
    [Fact]
    public async Task A_refused_save_is_warned_about_once_per_vault()
    {
        var logger = new ListLogger<DocsFromDraftsFlow>();

        using var scope = host.Host.Services.CreateScope();

        var flow = new DocsFromDraftsFlow(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), scope.ServiceProvider.GetRequiredService<FlowCatalogue>(), logger);

        await flow.EnsureAsync("vault-nobody-has-added", CancellationToken.None);
        await flow.EnsureAsync("vault-nobody-has-added", CancellationToken.None);
        await flow.TryEnsureAsync("vault-nobody-has-added", CancellationToken.None);

        Assert.Single(logger.Entries, entry => entry.Level == LogLevel.Warning);
    }

    private async Task EnsureAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<DocsFromDraftsFlow>().EnsureAsync(PowerLoomHost.Vault, CancellationToken.None);
    }

    private async Task ScanAsync()
    {
        await host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync(context => context.PublishAsync(new ScanVaultDrafts(PowerLoomHost.Vault)));
    }

    private async Task<string> SaveOwnFlowAsync(string name, string? trigger)
    {
        var node = new FlowNodeInput("start", "agent", Agent, "docs", "Docs", 1, new FlowPosition(0, 0));
        var saved = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), trigger), "/api/flows").Receive<SavedFlow>();

        return saved!.Id;
    }

    private async Task<List<Flow>> FlowsOfAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.AsNoTracking().Where(flow => flow.Vault == vault && (flow.Name == DocsFromDraftsFlow.Name || flow.Name == OwnFlowName)).OrderBy(flow => flow.Id).ToListAsync();
    }

    private async Task DeleteFlowAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().Flows.Where(flow => flow.Id == id).ExecuteDeleteAsync();
    }

    private async Task<bool> IsSeededAsync(string vault)
    {
        using var scope = host.Host.Services.CreateScope();

        return await VaultSettings.ReadRawAsync(scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>(), vault, DocsFromDraftsFlow.SeededSetting, CancellationToken.None) is not null;
    }

    private async Task<string?> AgentDefinitionAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definitions = await db.Database.SqlQuery<string>($"select definition::text as \"Value\" from agent_config.agent where id = {Agent}").ToListAsync();

        return definitions.Count == 0 ? null : definitions[0];
    }

    private async Task ConfigureAgentAsync(bool configured)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = Agent, label = Agent, enabled = false, handles = new[] { "docs" } });

        if (configured)
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        }
        else
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        }
    }

    private async Task RestoreAgentAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (_previousAgent is null)
        {
            await db.Database.ExecuteSqlAsync($"DELETE FROM agent_config.agent WHERE id = {Agent}");
        }
        else
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({Agent}, {_previousAgent}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
        }
    }

    // The flows and markers of every vault, so the next test meets vaults the system flow was never made for (other tests leave flows in
    // the vault, so the queries look at the names of this class's only).
    private async Task ForgetAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.Flows.Where(flow => flow.Name == DocsFromDraftsFlow.Name || flow.Name == OwnFlowName).ExecuteDeleteAsync();
        await db.Configs.Where(row => row.Key.EndsWith($":{DocsFromDraftsFlow.SeededSetting}")).ExecuteDeleteAsync();
    }

    // The vault the add-vault test made: its row, schedule, settings and folder.
    private async Task RemoveAddedVaultAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        await db.TaskSchedules.Where(schedule => schedule.Vault == AddedVault).ExecuteDeleteAsync();
        await db.Configs.Where(row => row.Key.StartsWith($"vault:{AddedVault}:")).ExecuteDeleteAsync();
        await db.Vaults.Where(vault => vault.Name == AddedVault).ExecuteDeleteAsync();

        var folder = Path.Combine(host.VaultsRoot, AddedVault);

        if (Directory.Exists(folder))
            Directory.Delete(folder, true);
    }
}
