using PowerLoom.Contracts;
using PowerLoom.Infrastructure.Messaging;
using Wolverine;
using Wolverine.Runtime.Handlers;

namespace PowerLoom.MailIntegration.Features.Sync;

// Wolverine handler of the mail sync message (the cron's and Import now's); the work is MailSync's. A message sent before the vault's last run
// began is dropped (MailRunLog): that run has done what it asked.
public static class SyncMailHandler
{
    public static void Configure(HandlerChain chain)
    {
        chain.DropFailedRuns();
    }

    public static async Task Handle(SyncMail message, Envelope envelope, MailRunLog runLog, MailSync sync, ILogger<SyncMail> logger, CancellationToken cancellation)
    {
        if (!runLog.TryBegin(message.Vault, envelope.SentAt))
        {
            logger.LogInformation("mail sync {Vault}: a run began after this was asked for, so it is not run again", message.Vault);

            return;
        }

        var handled = await sync.RunAsync(message.Vault, cancellation);

        logger.LogInformation("mail sync {Vault}: {Handled} mail(s) handled", message.Vault, handled);
    }
}
