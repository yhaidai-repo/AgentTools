namespace PowerLoom.MailIntegration.Features.Replies.Models;

// What a proposed reply's task keeps in `data.mailReplyProposal`: the mail task it answers.
public sealed record MailReplyProposalMarker(string TaskId);
