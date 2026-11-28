using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;
using PowerLoom.MailIntegration.Features.Sync;
using PowerLoom.MailIntegration.Features.Trusted;
using PowerLoom.MailIntegration.Features.Trusted.Models;
using PowerLoom.MailIntegration.Settings;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Settings;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Mail;

// What the mail tests share: the vault's mailboxes (fake ones), flows with the New mail trigger, a tracked mail sync run, and a clean-up
// that leaves the test vault as it was. The fake mailboxes' provider verifies every sender's domain unless a test says otherwise, so a
// New mail flow fires once its sender is trusted (TrustAsync).
internal sealed class MailTestKit(PowerLoomHost host)
{
    public const string Agent = "mail-planner";

    public const string ImapAuthservId = "imap.test";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    private readonly List<string> _flows = [];
    private readonly List<string> _mailboxes = [];

    public FakeMailboxReaders Readers => host.Host.Services.GetRequiredService<FakeMailboxReaders>();

    public Task SeedAgentAsync() => SeedAgentAsync(Agent, "planning");

    public async Task SeedAgentAsync(string agent, string kind)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var definition = JsonSerializer.Serialize(new { id = agent, label = agent, enabled = false, handles = new[] { kind } });

        await db.Database.ExecuteSqlAsync($"INSERT INTO agent_config.agent (id, definition) VALUES ({agent}, {definition}::jsonb) ON CONFLICT (id) DO UPDATE SET definition = excluded.definition");
    }

    public async Task<(MailboxConnection Connection, FakeMailbox Mailbox)> ConnectAsync(string kind, string? folder = null, string? name = null)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<MailSettingsStore>();
        var settings = await store.ReadAsync(PowerLoomHost.Vault, CancellationToken.None);
        var connection = new MailboxConnection { Id = $"mbx-{Guid.NewGuid():N}"[..12], Name = name ?? $"{kind} box", Kind = kind, Folder = folder ?? "", Account = "me@mailbox.test", RefreshToken = "refresh", ImapHost = "imap.test", ImapUser = "me", ImapPassword = "app-password", DmarcAuthservId = ImapAuthservId };

        settings.Mailboxes.Add(connection);
        await store.SaveAsync(PowerLoomHost.Vault, settings, CancellationToken.None);
        _mailboxes.Add(connection.Id);

        var mailbox = Readers.MailboxOf(connection);

        mailbox.ProviderAuthservId = AuthservIdOf(kind);

        return (connection, mailbox);
    }

    // The authserv-id each kind's provider writes into its Authentication-Results header (MailProviders.TrustsAuthservId).
    private static string AuthservIdOf(string kind) => kind switch
    {
        MailboxKinds.Gmail => "mx.google.com",
        MailboxKinds.Microsoft365 => "mail.protection.outlook.com",
        _ => ImapAuthservId,
    };

    // The senders a New mail flow may fire for (every flow fires only for a trusted sender).
    public async Task TrustAsync(params string[] senders)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<TrustedAddresses>().SaveAsync(new SaveTrustedAddressesRequest(senders), CancellationToken.None);
    }

    public Task<string> SaveFlowAsync(string name, MailTriggerFilter? filter) => SaveFlowAsync(name, filter, Agent, "planning");

    public async Task<string> SaveFlowAsync(string name, MailTriggerFilter? filter, string agent, string kind)
    {
        var node = new FlowNodeInput("start", "agent", agent, kind, "{kind} for {flow}", 1, new FlowPosition(0, 0));
        var saved = await host.Host.PutJson(new FlowInput(null, PowerLoomHost.Vault, name, new FlowDefinitionInput([node], []), FlowTriggers.NewMail, null, filter), "/api/flows").Receive<SavedFlow>();

        _flows.Add(saved!.Id);

        return saved.Id;
    }

    // One sync run of the vault; the events it publishes are handled (the flows started) before it returns.
    public Task<ITrackedSession> SyncAsync()
    {
        return host.Host.Services.TrackActivity().Timeout(Timeout).ExecuteAndWaitAsync((Func<Wolverine.IMessageContext, Task>)(async _ =>
        {
            using var scope = host.Host.Services.CreateScope();

            await scope.ServiceProvider.GetRequiredService<MailSync>().RunAsync(PowerLoomHost.Vault, CancellationToken.None);
        }));
    }

    public async Task<List<MailMessage>> MessagesAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().MailMessages.AsNoTracking().Where(row => row.MailboxId == mailboxId).OrderBy(row => row.ReceivedAt).ToListAsync();
    }

    public async Task<List<FlowTriggerEvent>> EventsAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowTriggerEvents.AsNoTracking().Where(row => row.Vault == PowerLoomHost.Vault && row.Trigger == FlowTriggers.NewMail).OrderBy(row => row.Id).ToListAsync();
    }

    public async Task<List<FlowExecution>> ExecutionsAsync(string flowId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().FlowExecutions.AsNoTracking().Where(execution => execution.FlowId == flowId).OrderBy(execution => execution.StartedAt).ToListAsync();
    }

    public async Task<MailboxState?> StateAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<MailStateStore>().ReadAsync(PowerLoomHost.Vault, mailboxId, CancellationToken.None);
    }

    // A mailbox's cursor set by hand (back to the start, to have the sync meet mails it handled before).
    public async Task SetCursorAsync(string mailboxId, string cursor)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<MailStateStore>();
        var state = await store.ReadAsync(PowerLoomHost.Vault, mailboxId, CancellationToken.None) ?? new MailboxState();

        state.Cursor = cursor;
        await store.SaveAsync(PowerLoomHost.Vault, mailboxId, state, CancellationToken.None);
    }

    public async Task RemoveMailboxAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().UpdateAsync(PowerLoomHost.Vault, all => { all.Mailboxes.RemoveAll(mailbox => mailbox.Id == mailboxId); return (0, true); }, CancellationToken.None);
    }

    // The mailbox the vault's link job reads, with the default subjects.
    public async Task ChooseLinkJobAsync(string mailboxId)
    {
        using var scope = host.Host.Services.CreateScope();
        var store = scope.ServiceProvider.GetRequiredService<MailSettingsStore>();

        await store.UpdateAsync(PowerLoomHost.Vault, all =>
        {
            all.LinkJob = new LinkJob { MailboxId = mailboxId };

            return (0, true);
        }, CancellationToken.None);
    }

    public async Task ChangeMailboxAsync(string mailboxId, Action<MailboxConnection> change)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().UpdateAsync(PowerLoomHost.Vault, all => { change(all.Mailboxes.Single(mailbox => mailbox.Id == mailboxId)); return (0, true); }, CancellationToken.None);
    }

    public async Task CleanAsync()
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var tasks = await db.FlowExecutions.Where(execution => _flows.Contains(execution.FlowId) && execution.ItemId != null).Select(execution => execution.ItemId!).ToListAsync();

        await db.Attachments.Where(attachment => tasks.Contains(attachment.ItemId!)).ExecuteDeleteAsync();
        await db.FlowTriggerEvents.Where(row => row.Trigger == FlowTriggers.NewMail && row.Vault == PowerLoomHost.Vault).ExecuteDeleteAsync();
        await db.FlowExecutions.Where(execution => _flows.Contains(execution.FlowId)).ExecuteDeleteAsync();
        await db.LocalItems.Where(item => tasks.Contains(item.Id)).ExecuteDeleteAsync();
        await db.Flows.Where(flow => _flows.Contains(flow.Id)).ExecuteDeleteAsync();
        await db.MailMessages.Where(row => _mailboxes.Contains(row.MailboxId)).ExecuteDeleteAsync();
        await scope.ServiceProvider.GetRequiredService<MailSettingsStore>().SaveAsync(PowerLoomHost.Vault, new MailSettings(), CancellationToken.None);
        await GlobalSettings.DeleteAsync(db, TrustedAddressesSetting.Key, CancellationToken.None);

        foreach (var mailbox in _mailboxes)
        {
            await scope.ServiceProvider.GetRequiredService<MailStateStore>().DeleteAsync(PowerLoomHost.Vault, mailbox, CancellationToken.None);
            Readers.Forget(mailbox);
        }
    }
}
