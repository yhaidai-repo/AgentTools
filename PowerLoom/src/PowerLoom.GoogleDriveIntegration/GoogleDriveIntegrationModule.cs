using JasperFx;
using Wolverine.Attributes;

// Google (Drive, and Calendar's sign-in and client) as its own library, like Read SQL: Wolverine scans it for endpoints, JasperFx for commands.
// Only the host references it.
[assembly: WolverineModule]
[assembly: JasperFxAssembly]
