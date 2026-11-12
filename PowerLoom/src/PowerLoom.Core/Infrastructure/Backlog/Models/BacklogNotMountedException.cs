namespace PowerLoom.Infrastructure.Backlog.Models;

// A write the backlog files refused because the vault's backlog folder may not be mounted. The renders and the chat opener
// check first and return the reason as a result; this stops any other writer from creating the folder.
public sealed class BacklogNotMountedException(string message) : InvalidOperationException(message);
