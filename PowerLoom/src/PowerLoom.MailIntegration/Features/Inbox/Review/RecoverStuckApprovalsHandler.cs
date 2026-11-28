namespace PowerLoom.MailIntegration.Features.Inbox.Review;

public static class RecoverStuckApprovalsHandler
{
    public static Task Handle(RecoverStuckApprovals message, StuckApprovalRecovery recovery, CancellationToken cancellation) => recovery.RecoverAsync(cancellation);
}
