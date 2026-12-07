using Microsoft.EntityFrameworkCore;
using PowerLoom.Persistence;

namespace PowerLoom.Domain.Tasks;

// App-generated items carry a key naming their subject (local_item.data.key), so a rerun never creates the same item
// twice, whatever its status. A unique index (PBI, key) backs this up.
public static class ItemKeys
{
    public static string DraftKey(int captureId) => $"draft:{captureId}";

    // A vault draft's identity, whatever its file is called: the capture id VaultCapture wrote into it, else (an old draft, or one written
    // by hand) its name and `captured` date.
    public static string VaultDraftKey(string captureId, string name, string captured) =>
        string.IsNullOrWhiteSpace(captureId) ? $"{name}:{captured}" : $"draft:{captureId}";

    public static string DraftRetryKey(string draftKey) => $"{draftKey}:retry";

    public static string DocumentKey(string url) => $"doc:{url}";

    public static string RepoConfirmationKey(IEnumerable<string> repos) => $"repos:{string.Join(",", repos.Order(StringComparer.Ordinal))}";

    public static Task<bool> HasItemWithKeyAsync(PowerLoomDbContext db, int adoId, string key, CancellationToken cancellation)
    {
        return db.LocalItems.FromSql($"select * from local_item where pbi_id = {adoId} and data->>'key' = {key}").AnyAsync(cancellation);
    }
}
