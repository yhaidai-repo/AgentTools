using JasperFx;
using Wolverine.Attributes;

// Mailboxes (Gmail, Microsoft 365, IMAP) as their own library, like Google Drive: Wolverine scans it for endpoints and handlers,
// JasperFx for commands. Only the host references it.
[assembly: WolverineModule]
[assembly: JasperFxAssembly]
