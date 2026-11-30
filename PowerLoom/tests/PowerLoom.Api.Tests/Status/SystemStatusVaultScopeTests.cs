using Alba;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Features.Status.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Status;

[Collection(PowerLoomCollection.Name)]
public sealed class SystemStatusVaultScopeTests(PowerLoomHost host)
{
    private const string OtherVault = "status-scope-other";
    private const string OtherTask = "HT-SCOPE-1";
    private const string StalledTask = "VR-SCOPE-1";
    private const string OtherConnection = "scope-other-sql";

    [Fact]
    public async Task The_status_of_a_vault_leaves_out_the_tasks_connections_and_schedules_of_another_vault()
    {
        await SeedOtherVaultAsync();

        var own = await host.Host.GetAsJson<SystemStatus>($"/api/status?vault={PowerLoomHost.Vault}");
        var other = await host.Host.GetAsJson<SystemStatus>($"/api/status?vault={OtherVault}");
        var everything = await host.Host.GetAsJson<SystemStatus>("/api/status");

        Assert.DoesNotContain(own!.Attention, item => Mentions(item, OtherTask) || Mentions(item, StalledTask) || Mentions(item, OtherConnection));
        Assert.DoesNotContain(own.Outside, state => state.Detail.Contains(OtherConnection));
        Assert.DoesNotContain(own.Schedules, schedule => schedule.Key == $"drafts:{OtherVault}");
        Assert.Contains(own.Schedules, schedule => schedule.Key == $"drafts:{PowerLoomHost.Vault}");
        Assert.Contains(other!.Attention, item => Mentions(item, OtherTask));
        Assert.Contains(other.Attention, item => Mentions(item, StalledTask));
        Assert.Contains(other.Attention, item => Mentions(item, OtherConnection));
        Assert.DoesNotContain(other.Schedules, schedule => schedule.Key == $"drafts:{PowerLoomHost.Vault}");
        Assert.Contains(everything!.Schedules, schedule => schedule.Key == $"drafts:{OtherVault}");
        Assert.Contains(everything.Schedules, schedule => schedule.Key == $"drafts:{PowerLoomHost.Vault}");
    }

    [Fact]
    public async Task A_failing_connection_names_the_connection_and_not_the_error_with_its_server_address()
    {
        await SeedOtherVaultAsync();

        var other = await host.Host.GetAsJson<SystemStatus>($"/api/status?vault={OtherVault}");
        var message = other!.Attention.Single(item => Mentions(item, OtherConnection)).Message;

        Assert.DoesNotContain("10.35.15.65", message);
        Assert.DoesNotContain("1433", message);
    }

    private static bool Mentions(Attention item, string text) => item.Message.Contains(text);

    private async Task SeedOtherVaultAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();

        if (db.Vaults.Any(vault => vault.Name == OtherVault))
            return;

        db.Vaults.Add(new Vault { Name = OtherVault, Features = "{}", CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        db.LocalItems.Add(NewItem(OtherTask, ItemKinds.Human, "human", "Access to Azure DevOps work items for chat", DateTime.UtcNow, AccessRequestData));
        db.LocalItems.Add(NewItem(StalledTask, "vault-review", "agent:vault-review", "Review the vault", DateTime.UtcNow.AddDays(-3), """{"createdBy":"schedule"}"""));
        db.DataAccesses.AddRange(Enumerable.Range(1, 3).Select(minutes => Call(OtherVault, OtherConnection, DateTime.UtcNow.AddMinutes(-minutes))));
        await db.SaveChangesAsync();
    }

    private const string AccessRequestData = "{\"accessRequest\":{\"kind\":\"azure\",\"resource\":\"scope-other-azure\",\"agentTaskId\":null}}";

    private static LocalItem NewItem(string id, string kind, string assignee, string title, DateTime createdAt, string data)
    {
        return new LocalItem { Id = id, Kind = kind, Vault = OtherVault, Title = title, Status = ItemStatus.Open, Assignee = assignee, HeldBy = "[]", Data = data, CreatedAt = createdAt };
    }

    private static DataAccess Call(string vault, string connection, DateTime startedAt)
    {
        return new DataAccess { Vault = vault, AgentId = "research", RunId = 1, Tool = "sql_tool", Kind = "sql", Resource = connection, Target = connection, Request = "probe", Outcome = "failed", Reason = "Failed to connect to 10.35.15.65:1433", StartedAt = startedAt };
    }
}
