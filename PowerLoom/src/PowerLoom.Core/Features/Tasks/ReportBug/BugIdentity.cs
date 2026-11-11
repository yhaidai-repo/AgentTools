using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using PowerLoom.Domain.Pbis.Models;

namespace PowerLoom.Features.Tasks.ReportBug;

// What makes two bug reports the same report (user decision 2026-11-11): the vault, the PBI, the title, the repro and the priority,
// plus the reporter's own request identity when it gives one (an agent's: its task and the same fields). The same report within
// WindowHours returns the bug already made, so a retried call, a lost answer or a second reporter of the same words make no duplicate;
// a changed field is a new report, never a conflict.
public static class BugIdentity
{
    public const int WindowHours = 24;

    public static string Of(string? requestId, NewPbi bug)
    {
        var text = JsonSerializer.Serialize(new { requestId, bug.Vault, bug.ParentId, bug.Title, bug.DescriptionMd, bug.Priority });

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
    }
}
