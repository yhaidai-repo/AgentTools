namespace PowerLoom.MailIntegration.Settings;

// A mailbox as stored when each one carried its own link job subjects.
public sealed record PreLinkJobMailbox(string Id, List<string>? LinkJobSubjects);
