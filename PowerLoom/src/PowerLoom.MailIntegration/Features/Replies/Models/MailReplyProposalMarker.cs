namespace PowerLoom.MailIntegration.Features.Replies.Models;

// What a proposed reply's task keeps in `data.mailReplyProposal`: the mail task it answers. A reply to a problem report also keeps the
// report (`Report`: its reference, sender and mailbox) and each mail's draft (`Parts`, the first one's task is `TaskId`): the mails
// of the other parts are answered by the same reply.
public sealed record MailReplyProposalMarker(string TaskId, string? Report = null, IReadOnlyList<MailReplyPart>? Parts = null);
