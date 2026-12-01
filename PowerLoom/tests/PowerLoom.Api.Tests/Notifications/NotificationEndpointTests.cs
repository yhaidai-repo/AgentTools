using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.MailIntegration.Features.Notifications;
using PowerLoom.MailIntegration.Features.Notifications.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Notifications;

// GET /api/notifications lists the vault's unseen mails from the admin address, newest first, at most five, with the count of all of them;
// Dismiss sets one seen.
[Collection(PowerLoomCollection.Name)]
public sealed class NotificationEndpointTests(PowerLoomHost host) : IAsyncLifetime
{
    private static readonly DateTime Start = new(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc);

    public Task InitializeAsync() => DeleteAllAsync();

    public Task DisposeAsync() => DeleteAllAsync();

    [Fact]
    public async Task The_unseen_ones_come_newest_first_capped_at_five_with_the_total()
    {
        var ids = await AddAsync(7);

        var notices = await ListAsync();

        Assert.Equal(AdminMailNotifications.MaxListed, notices.Items.Count);
        Assert.Equal(7, notices.Total);
        Assert.Equal(ids.AsEnumerable().Reverse().Take(5), notices.Items.Select(notice => notice.Id));
        Assert.Equal(["Mail 7", "Mail 6", "Mail 5", "Mail 4", "Mail 3"], notices.Items.Select(notice => notice.Subject));
    }

    [Fact]
    public async Task A_vault_with_none_gets_an_empty_list_and_a_total_of_zero()
    {
        var notices = await ListAsync();

        Assert.Empty(notices.Items);
        Assert.Equal(0, notices.Total);
    }

    [Fact]
    public async Task A_notice_carries_what_the_card_shows_and_the_open_inbox_link_needs()
    {
        await AddAsync(1);

        var notice = Assert.Single((await ListAsync()).Items);

        Assert.Equal(("admin@author.example", "Mail 1", Start, InboxKinds.Gmail, "id-1@mail.example"), (notice.Sender, notice.Subject, notice.ReceivedAt, notice.InboxKind, notice.InternetMessageId));
    }

    [Fact]
    public async Task Dismiss_sets_it_seen_so_it_leaves_the_list_and_the_total_and_the_next_one_shows()
    {
        var ids = await AddAsync(2);

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url($"/api/notifications/{ids[1]}/dismiss");
            scenario.StatusCodeShouldBe(204);
        });

        var notices = await ListAsync();

        Assert.Equal((1, 1), (notices.Items.Count, notices.Total));
        Assert.Equal(ids[0], notices.Items[0].Id);
        Assert.True(await IsSeenAsync(ids[1]));
    }

    [Fact]
    public async Task Dismissing_one_already_dismissed_is_fine_and_an_unknown_one_is_not_found()
    {
        var ids = await AddAsync(1);

        for (var attempt = 0; attempt < 2; attempt++)
        {
            await host.Host.Scenario(scenario =>
            {
                scenario.Post.Url($"/api/notifications/{ids[0]}/dismiss");
                scenario.StatusCodeShouldBe(204);
            });
        }

        await host.Host.Scenario(scenario =>
        {
            scenario.Post.Url("/api/notifications/999999999/dismiss");
            scenario.StatusCodeShouldBe(404);
        });
    }

    private async Task<AdminMailNotices> ListAsync()
    {
        var result = await host.Host.Scenario(scenario => scenario.Get.Url($"/api/notifications?vault={PowerLoomHost.Vault}"));

        return await result.ReadAsJsonAsync<AdminMailNotices>() ?? throw new InvalidOperationException("No body.");
    }

    // `count` unseen notifications, each an hour after the one before; their ids, oldest first.
    private async Task<List<long>> AddAsync(int count)
    {
        using var scope = host.Host.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var rows = Enumerable.Range(1, count).Select(RowOf).ToList();

        db.AdminMailNotifications.AddRange(rows);
        await db.SaveChangesAsync();

        return rows.Select(row => row.Id).ToList();
    }

    private static AdminMailNotification RowOf(int number)
    {
        return new AdminMailNotification
        {
            Vault = PowerLoomHost.Vault,
            MailboxId = "mbx-1",
            MessageId = $"m{number}",
            InternetMessageId = $"id-{number}@mail.example",
            Sender = "admin@author.example",
            Subject = $"Mail {number}",
            ReceivedAt = Start.AddHours(number - 1),
            InboxKind = InboxKinds.Gmail,
        };
    }

    private async Task<bool> IsSeenAsync(long id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AdminMailNotifications.AsNoTracking().Where(row => row.Id == id).Select(row => row.Seen).SingleAsync();
    }

    private async Task DeleteAllAsync()
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().AdminMailNotifications.ExecuteDeleteAsync();
    }
}
