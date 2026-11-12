using PowerLoom.Contracts.Imports;

namespace PowerLoom.Features.ImportSources.Models;

// The mail sync's last look at its sources (the connected mailboxes), saved for the pages. `Configured` is true once a mailbox was read.
public sealed record ImportRunStatus(bool Configured, string CheckedAt, IReadOnlyList<ImportSourceStatus> Sources);
