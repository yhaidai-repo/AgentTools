using System.Text.Json;
using Microsoft.Extensions.Options;
using PowerLoom.Infrastructure.ChatLaunch;

namespace PowerLoom.Api.Tests.Continue;

public sealed class DesktopConversationCatalogTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "powerloom-chat-catalog", Guid.NewGuid().ToString("N"));
    private const string Id = "11111111-1111-4111-8111-111111111111";

    [Fact]
    public async Task Claude_lists_only_valid_unarchived_root_sessions_and_survives_partial_writes()
    {
        var folder = Path.Combine(_root, "account", "organization");
        Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(Path.Combine(folder, "local_good.json"), JsonSerializer.Serialize(new { sessionId = "local_" + Id, title = "A desktop chat", cwd = "D:/repo", lastActivityAt = 1793200000000, isArchived = false }));
        await File.WriteAllTextAsync(Path.Combine(folder, "local_archived.json"), JsonSerializer.Serialize(new { sessionId = "local_22222222-2222-4222-8222-222222222222", isArchived = true }));
        await File.WriteAllTextAsync(Path.Combine(folder, "local_subagent.json"), JsonSerializer.Serialize(new { sessionId = "local_33333333-3333-4333-8333-333333333333", spawnedFrom = "parent" }));
        await File.WriteAllTextAsync(Path.Combine(folder, "local_partial.json"), "{\"sessionId\":");
        await File.WriteAllTextAsync(Path.Combine(folder, "local_bad_id.json"), """{"sessionId":"local_../../escape"}""");

        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { ClaudeSessionsRoot = _root }));
        var result = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);
        Assert.True(result.Ok);
        var chat = Assert.Single(result.Value);

        Assert.Equal(("local_" + Id, "A desktop chat", "D:/repo"), (chat.Id, chat.Title, chat.Folder));
        Assert.Equal(DateTimeOffset.FromUnixTimeMilliseconds(1793200000000), chat.UpdatedAt);
    }

    [Fact]
    public async Task Codex_uses_latest_titles_and_reads_only_the_header_excluding_subagents_and_archives()
    {
        var sessions = Path.Combine(_root, "sessions", "2026", "10", "29");
        Directory.CreateDirectory(sessions);
        await File.WriteAllTextAsync(Path.Combine(_root, "session_index.jsonl"), $"{{\"id\":\"{Id}\",\"thread_name\":\"Old name\"}}\n{{\"id\":\"{Id}\",\"thread_name\":\"New name\"}}\n{{partial");
        var header = JsonSerializer.Serialize(new { type = "session_meta", payload = new { id = Id, cwd = "D:/repo", source = "cli" } });
        await File.WriteAllTextAsync(Path.Combine(sessions, "rollout-main.jsonl"), header + "\nTHIS IS NOT JSON AND MUST NOT BE PARSED AS METADATA");
        await File.WriteAllTextAsync(Path.Combine(sessions, "rollout-child.jsonl"), JsonSerializer.Serialize(new { type = "session_meta", payload = new { id = "22222222-2222-4222-8222-222222222222", parent_thread_id = Id, source = new { subagent = "reviewer" } } }));
        var archived = Path.Combine(_root, "archived_sessions");
        Directory.CreateDirectory(archived);
        await File.WriteAllTextAsync(Path.Combine(archived, "rollout-archived.jsonl"), header);

        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { CodexHistoryRoot = _root }));
        var result = await catalog.ReadAsync(CodexDesktopLauncher.LauncherId, CancellationToken.None);
        Assert.True(result.Ok);
        var chat = Assert.Single(result.Value);

        Assert.Equal((Id, "New name", "D:/repo"), (chat.Id, chat.Title, chat.Folder));
    }

    [Fact]
    public async Task Missing_history_is_a_clear_configuration_problem()
    {
        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { ClaudeSessionsRoot = _root }));
        var result = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);

        Assert.False(result.Ok);
        Assert.Contains("Set-DesktopChatHistory.ps1", result.Problem.Detail);
    }

    [Fact]
    public async Task Explicit_user_forks_remain_selectable_in_both_apps()
    {
        Directory.CreateDirectory(_root);
        var claude = new { sessionId = "local_" + Id, title = "User fork", spawnedFrom = new { sideSession = true, userFork = true } };
        await File.WriteAllTextAsync(Path.Combine(_root, "local_fork.json"), JsonSerializer.Serialize(claude));
        var sessions = Path.Combine(_root, "sessions");
        Directory.CreateDirectory(sessions);
        var codex = new { type = "session_meta", payload = new { id = Id, parent_thread_id = "parent", source = "cli" } };
        await File.WriteAllTextAsync(Path.Combine(sessions, "rollout-fork.jsonl"), JsonSerializer.Serialize(codex));
        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { ClaudeSessionsRoot = _root, CodexHistoryRoot = _root }));
        var claudeResult = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);
        var codexResult = await catalog.ReadAsync(CodexDesktopLauncher.LauncherId, CancellationToken.None);

        Assert.True(claudeResult.Ok);
        Assert.True(codexResult.Ok);
        Assert.Equal("local_" + Id, Assert.Single(claudeResult.Value).Id);
        Assert.Equal(Id, Assert.Single(codexResult.Value).Id);
    }

    [Fact]
    public async Task Claude_rereads_only_changed_files_and_drops_vanished_ones()
    {
        Directory.CreateDirectory(_root);
        var unchanged = Path.Combine(_root, "local_a.json");
        var removed = Path.Combine(_root, "local_b.json");
        var stamp = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        await WriteClaudeAsync(unchanged, Id, "First title", stamp);
        await WriteClaudeAsync(removed, "22222222-2222-4222-8222-222222222222", "Removed", stamp);
        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { ClaudeSessionsRoot = _root }));
        await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);

        await WriteClaudeAsync(unchanged, Id, "Silent edit", stamp);
        File.Delete(removed);
        var cached = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);
        await WriteClaudeAsync(unchanged, Id, "Real edit", stamp.AddMinutes(1));
        var changed = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);

        Assert.Equal("First title", Assert.Single(cached.Value!).Title);
        Assert.Equal("Real edit", Assert.Single(changed.Value!).Title);
    }

    [Fact]
    public async Task Codex_names_are_cached_until_the_index_changes_and_long_headers_are_read()
    {
        var sessions = Path.Combine(_root, "sessions");
        Directory.CreateDirectory(sessions);
        var index = Path.Combine(_root, "session_index.jsonl");
        var stamp = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        await File.WriteAllTextAsync(index, $"{{\"id\":\"{Id}\",\"thread_name\":\"One\"}}\n");
        File.SetLastWriteTimeUtc(index, stamp);
        var padding = new string('x', 20_000);
        var header = JsonSerializer.Serialize(new { type = "session_meta", payload = new { id = Id, cwd = "D:/repo", source = "cli", padding } });
        await File.WriteAllTextAsync(Path.Combine(sessions, "rollout-main.jsonl"), header + "\nrest");
        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { CodexHistoryRoot = _root }));
        var first = await catalog.ReadAsync(CodexDesktopLauncher.LauncherId, CancellationToken.None);

        await File.WriteAllTextAsync(index, $"{{\"id\":\"{Id}\",\"thread_name\":\"Two\"}}\n");
        File.SetLastWriteTimeUtc(index, stamp);
        var cached = await catalog.ReadAsync(CodexDesktopLauncher.LauncherId, CancellationToken.None);
        File.SetLastWriteTimeUtc(index, stamp.AddMinutes(1));
        var renamed = await catalog.ReadAsync(CodexDesktopLauncher.LauncherId, CancellationToken.None);

        Assert.Equal("One", Assert.Single(first.Value!).Title);
        Assert.Equal("One", Assert.Single(cached.Value!).Title);
        Assert.Equal("Two", Assert.Single(renamed.Value!).Title);
    }

    [Fact]
    public async Task Lines_split_across_buffers_keep_the_cap_and_the_partial_last_line()
    {
        var text = new string('a', 20_000) + "\n" + "b\n" + "tail";
        using var lines = new BoundedLineReader(new StringReader(text), 25_000);

        Assert.Equal(20_000, (await lines.ReadLineAsync(CancellationToken.None))!.Length);
        Assert.Equal("b", await lines.ReadLineAsync(CancellationToken.None));
        Assert.Equal("tail", await lines.ReadLineAsync(CancellationToken.None));
        Assert.Null(await lines.ReadLineAsync(CancellationToken.None));
    }

    [Fact]
    public async Task A_line_over_the_cap_is_not_returned()
    {
        using var lines = new BoundedLineReader(new StringReader(new string('a', 30_000) + "\nnext\n"), 25_000);

        Assert.Null(await lines.ReadLineAsync(CancellationToken.None));
    }

    private static async Task WriteClaudeAsync(string path, string id, string title, DateTime stamp)
    {
        await File.WriteAllTextAsync(path, JsonSerializer.Serialize(new { sessionId = "local_" + id, title, cwd = "D:/repo" }));
        File.SetLastWriteTimeUtc(path, stamp);
    }

    [Fact]
    public async Task A_file_locked_during_the_first_read_appears_once_released_without_a_new_write_time()
    {
        Directory.CreateDirectory(_root);
        var path = Path.Combine(_root, "local_locked.json");
        var stamp = new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc);
        await WriteClaudeAsync(path, Id, "Locked once", stamp);
        var catalog = new DesktopConversationCatalog(Options.Create(new ChatOptions { ClaudeSessionsRoot = _root }));
        FileStream? held = new(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);

        var whileLocked = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);
        await held.DisposeAsync();
        var afterRelease = await catalog.ReadAsync(ClaudeDesktopLauncher.LauncherId, CancellationToken.None);

        Assert.Empty(whileLocked.Value!);
        Assert.Equal("Locked once", Assert.Single(afterRelease.Value!).Title);
    }

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }
}
