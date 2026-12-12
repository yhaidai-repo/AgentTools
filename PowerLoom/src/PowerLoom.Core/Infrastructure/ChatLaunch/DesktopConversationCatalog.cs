using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Extensions.Options;
using PowerLoom.Contracts;
using PowerLoom.Infrastructure.ChatLaunch.Models;

namespace PowerLoom.Infrastructure.ChatLaunch;

// Only metadata is returned. The runner's agent sessions and archived/subagent conversations are not choices.
public sealed class DesktopConversationCatalog(IOptions<ChatOptions> options)
{
    private const int MetadataLimit = 2 * 1024 * 1024;
    private static readonly EnumerationOptions Scan = new() { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };

    private readonly ConcurrentDictionary<string, CachedFile<DesktopConversation>> _claudeFiles = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, CachedFile<CodexSession>> _codexFiles = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, CachedFile<Dictionary<string, string>>> _codexNameIndexes = new(StringComparer.Ordinal);

    public async Task<Outcome<IReadOnlyList<DesktopConversation>>> ReadAsync(string launcher, CancellationToken cancellation)
    {
        var root = launcher switch
        {
            CodexDesktopLauncher.LauncherId => options.Value.CodexHistoryRoot,
            ClaudeDesktopLauncher.LauncherId => options.Value.ClaudeSessionsRoot,
            _ => "",
        };

        if (string.IsNullOrWhiteSpace(root) || !Directory.Exists(root))
            return Outcome<IReadOnlyList<DesktopConversation>>.Failure(Problem.Invalid("Desktop chat history isn't available. Run scripts/Set-DesktopChatHistory.ps1 and recreate PowerLoom's backend to connect the read-only history folders."));

        try
        {
            var chats = launcher == CodexDesktopLauncher.LauncherId
                ? await CodexAsync(root, cancellation)
                : await ClaudeAsync(root, cancellation);

            return Outcome<IReadOnlyList<DesktopConversation>>.Success(chats.DistinctBy(chat => chat.Id).OrderByDescending(chat => chat.UpdatedAt).ToList());
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Outcome<IReadOnlyList<DesktopConversation>>.Failure(Problem.Invalid("Desktop chat history couldn't be read. Check its read-only folder mounts and retry."));
        }
    }

    private async Task<List<DesktopConversation>> ClaudeAsync(string root, CancellationToken cancellation)
    {
        var files = Files(root, "local_*.json").ToList();

        return await CachedAsync(_claudeFiles, files, file => ReadClaudeAsync(file, cancellation));
    }

    private static async Task<DesktopConversation?> ReadClaudeAsync(FileInfo file, CancellationToken cancellation)
    {
        using var document = await MetadataAsync(file.FullName, firstLine: false, cancellation);

        if (document is null)
            return null;

        var data = document.RootElement;
        var id = Text(data, "sessionId");
        var delegated = HasValue(data, "spawnedFrom") && (!data.TryGetProperty("spawnedFrom", out var parent) || !Flag(parent, "userFork"));

        if (id is null || !id.StartsWith("local_", StringComparison.Ordinal) || !Guid.TryParseExact(id[6..], "D", out _) || Flag(data, "isArchived") || delegated)
            return null;

        return new DesktopConversation(id, Text(data, "title") ?? "Untitled chat", Text(data, "originCwd") ?? Text(data, "cwd") ?? "", Milliseconds(data, "lastActivityAt") ?? file.LastWriteTimeUtc);
    }

    private async Task<List<DesktopConversation>> CodexAsync(string root, CancellationToken cancellation)
    {
        var sessions = Path.Combine(root, "sessions");

        if (!Directory.Exists(sessions))
            throw new DirectoryNotFoundException();

        var names = await CodexNamesAsync(Path.Combine(root, "session_index.jsonl"), cancellation);
        var files = Files(sessions, "rollout-*.jsonl").ToList();
        var found = await CachedAsync(_codexFiles, files, file => ReadCodexAsync(file, cancellation));

        return found.Select(session => new DesktopConversation(session.Id, names.GetValueOrDefault(session.Id) ?? "Untitled chat", session.Folder, session.UpdatedAt)).ToList();
    }

    private static async Task<CodexSession?> ReadCodexAsync(FileInfo file, CancellationToken cancellation)
    {
        using var document = await MetadataAsync(file.FullName, firstLine: true, cancellation);

        if (document is null || Text(document.RootElement, "type") != "session_meta" || !document.RootElement.TryGetProperty("payload", out var data) || data.ValueKind != JsonValueKind.Object)
            return null;

        var id = Text(data, "id");

        // Explicit user forks can have a parent. Delegated agents use an object-valued source instead.
        if (!Guid.TryParseExact(id, "D", out _) || data.TryGetProperty("source", out var source) && source.ValueKind != JsonValueKind.String)
            return null;

        return new CodexSession(id!, Text(data, "cwd") ?? "", file.LastWriteTimeUtc);
    }

    private static async Task<List<T>> CachedAsync<T>(ConcurrentDictionary<string, CachedFile<T>> cache, List<FileInfo> files, Func<FileInfo, Task<T?>> read) where T : class
    {
        var found = new List<T>();

        foreach (var file in files)
        {
            var entry = await CachedEntryAsync(cache, file, read);

            if (entry.Value is not null)
                found.Add(entry.Value);
        }

        DropVanished(cache, files);

        return found;
    }

    private static async Task<CachedFile<T>> CachedEntryAsync<T>(ConcurrentDictionary<string, CachedFile<T>> cache, FileInfo file, Func<FileInfo, Task<T?>> read) where T : class
    {
        if (cache.TryGetValue(file.FullName, out var hit) && hit.LastWriteUtc == file.LastWriteTimeUtc)
            return hit;

        try
        {
            var entry = new CachedFile<T>(file.LastWriteTimeUtc, await read(file));
            cache[file.FullName] = entry;

            return entry;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return new CachedFile<T>(file.LastWriteTimeUtc, null);
        }
    }

    private static void DropVanished<T>(ConcurrentDictionary<string, CachedFile<T>> cache, List<FileInfo> files) where T : class
    {
        var current = files.Select(file => file.FullName).ToHashSet(StringComparer.Ordinal);

        foreach (var path in cache.Keys.Where(path => !current.Contains(path)))
            cache.TryRemove(path, out _);
    }

    private async Task<Dictionary<string, string>> CodexNamesAsync(string path, CancellationToken cancellation)
    {
        if (!File.Exists(path))
            return new Dictionary<string, string>(StringComparer.Ordinal);

        var entry = await CachedEntryAsync(_codexNameIndexes, new FileInfo(path), _ => ReadCodexNamesAsync(path, cancellation));

        foreach (var other in _codexNameIndexes.Keys.Where(key => key != path))
            _codexNameIndexes.TryRemove(other, out _);

        return entry.Value!;
    }

    private static async Task<Dictionary<string, string>?> ReadCodexNamesAsync(string path, CancellationToken cancellation)
    {
        var names = new Dictionary<string, string>(StringComparer.Ordinal);

        using var stream = Open(path);
        using var reader = new StreamReader(stream);
        using var lines = new BoundedLineReader(reader, MetadataLimit);

        // The index is append-only; later entries rename the same conversation.
        while (await lines.ReadLineAsync(cancellation) is { } line)
        {
            try
            {
                using var document = JsonDocument.Parse(line);
                var data = document.RootElement;

                if (Text(data, "id") is { } id && Text(data, "thread_name") is { } title)
                    names[id] = title;
            }
            catch (JsonException) { /* Ignore a partial append; the next request retries it. */ }
        }

        return names;
    }

    private static IEnumerable<FileInfo> Files(string root, string pattern) => Directory.EnumerateFiles(root, pattern, Scan)
        .Select(path => new FileInfo(path)).OrderByDescending(file => file.LastWriteTimeUtc).Take(2_000);

    private static FileStream Open(string path) => new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 4096, FileOptions.Asynchronous | FileOptions.SequentialScan);

    private static async Task<JsonDocument?> MetadataAsync(string path, bool firstLine, CancellationToken cancellation)
    {
        try
        {
            using var stream = Open(path);
            using var reader = new StreamReader(stream);
            var text = firstLine ? await FirstLineAsync(reader, cancellation) : stream.Length <= MetadataLimit ? await reader.ReadToEndAsync(cancellation) : null;

            return text is null ? null : JsonDocument.Parse(text);
        }
        catch (JsonException)
        {
            return null; // A deleted, partially written or unreadable entry must not hide the rest.
        }
    }

    private static async Task<string?> FirstLineAsync(StreamReader reader, CancellationToken cancellation)
    {
        using var lines = new BoundedLineReader(reader, MetadataLimit);

        return await lines.ReadLineAsync(cancellation);
    }

    private static string? Text(JsonElement data, string name) => data.ValueKind == JsonValueKind.Object && data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    private static bool Flag(JsonElement data, string name) => data.ValueKind == JsonValueKind.Object && data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
    private static bool HasValue(JsonElement data, string name) => data.ValueKind == JsonValueKind.Object && data.TryGetProperty(name, out var value) && value.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined);
    private static DateTimeOffset? Milliseconds(JsonElement data, string name) => data.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var milliseconds) && milliseconds is >= 0 and <= 253402300799999 ? DateTimeOffset.FromUnixTimeMilliseconds(milliseconds) : null;
}
