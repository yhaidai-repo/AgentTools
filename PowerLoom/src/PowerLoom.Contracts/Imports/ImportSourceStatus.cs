namespace PowerLoom.Contracts.Imports;

// What the mail sync saw in one source (a connected mailbox) on its last run: mails waiting (always 0, the sync reads what is new) and mails given up after failing.
public sealed record ImportSourceStatus(string Source, int Waiting, int Failed);
