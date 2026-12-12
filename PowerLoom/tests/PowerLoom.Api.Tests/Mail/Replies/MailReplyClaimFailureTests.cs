using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using PowerLoom.MailIntegration.Features.Replies;
using PowerLoom.MailIntegration.Features.Senders;
using PowerLoom.Persistence.Entities;

namespace PowerLoom.Api.Tests.Mail.Replies;

// A failure between the main claim and the send must not leave the mail unanswerable.
[Collection(PowerLoomCollection.Name)]
public sealed class MailReplyClaimFailureTests(PowerLoomHost host) : IAsyncLifetime
{
    private const int OtherMailsClaim = 2;

    private readonly MailReplyTestSetup _setup = new(host);

    public Task InitializeAsync() => _setup.Kit.SeedAgentAsync();

    public Task DisposeAsync() => _setup.CleanAsync();

    [Fact]
    public async Task A_token_cancelled_after_the_main_claim_does_not_stop_the_reply()
    {
        var received = await _setup.ReceiveAsync(flows: 2);
        using var cancelled = new CancellationTokenSource();

        using var scope = host.Host.Services.CreateScope();
        var replies = RepliesOf(scope, new HookedScopeFactory(host.Host.Services.GetRequiredService<IServiceScopeFactory>(), OtherMailsClaim, cancelled.Cancel));

        var sent = await replies.SendAsync(received.TaskIds[0], [received.TaskIds[1]], "Thanks", MailReplyTestSetup.ChatActor, null, cancelled.Token);

        var stored = await _setup.StoredMailAsync(received.MailboxId);

        Assert.True(sent.Ok, sent.Problem?.Detail);
        Assert.True(sent.Value!.Ok, sent.Value.Detail);
        Assert.Single(_setup.Servers.Sent);
        Assert.NotNull(stored.ReplySentAt);
    }

    [Fact]
    public async Task An_unexpected_failure_while_claiming_the_other_mails_gives_the_main_claim_back()
    {
        var received = await _setup.ReceiveAsync(flows: 2);

        using var scope = host.Host.Services.CreateScope();
        var replies = RepliesOf(scope, new HookedScopeFactory(host.Host.Services.GetRequiredService<IServiceScopeFactory>(), OtherMailsClaim, () => throw new InvalidOperationException("boom")));

        await Assert.ThrowsAsync<InvalidOperationException>(() => replies.SendAsync(received.TaskIds[0], [received.TaskIds[1]], "Thanks", MailReplyTestSetup.ChatActor, null, CancellationToken.None));

        var stored = await _setup.StoredMailAsync(received.MailboxId);

        Assert.Empty(_setup.Servers.Sent);
        Assert.Null(stored.ReplyClaimedAt);
        Assert.Null(stored.ReplySentAt);

        var again = await _setup.SendAsync(received.TaskIds[0], "Thanks");

        Assert.True(again.Ok, again.Detail);
    }

    private static MailReplies RepliesOf(IServiceScope scope, IServiceScopeFactory scopes)
    {
        var services = scope.ServiceProvider;

        return new MailReplies(services.GetRequiredService<MailReplyTargets>(), new MailReplyClaims(scopes, TimeProvider.System), services.GetRequiredService<TrustedSends>(), NullLogger<MailReplies>.Instance);
    }
}
