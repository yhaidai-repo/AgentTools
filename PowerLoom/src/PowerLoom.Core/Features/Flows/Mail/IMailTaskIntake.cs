using PowerLoom.Contracts;
using PowerLoom.Features.Flows.Models;

namespace PowerLoom.Features.Flows.Mail;

// What a flow's New mail task of one kind does with its mail before the task exists (a strategy keyed by the node's task kind, so
// flow's own code names no kind): it checks the mail, keeps what it needs of it, and says what the task's title, description and data
// are, or why the mail must not be worked on (the task is then made and cancelled with that reason: MailTaskRefusals).
public interface IMailTaskIntake
{
    // The task kind of the flow node this intake is for.
    string Kind { get; }

    // Whether the task gets the mail (.eml) and its attachments as its files.
    bool CopiesMailFiles { get; }

    Task<MailTaskIntake> ReceiveAsync(string vault, SyncTriggerMail mail, MailTaskFiles files, CancellationToken cancellation);

    // Once the task exists: what the intake kept of the mail points at it.
    Task LinkAsync(string recordKey, string taskId, CancellationToken cancellation);
}
