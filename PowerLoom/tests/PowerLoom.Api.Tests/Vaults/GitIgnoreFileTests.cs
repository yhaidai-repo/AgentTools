using Microsoft.Extensions.Options;
using PowerLoom.Features.Vaults.Add;
using PowerLoom.Infrastructure.Mcp;

namespace PowerLoom.Api.Tests.Vaults;

public sealed class GitIgnoreFileTests : IDisposable
{
    private readonly string root = Path.Combine(Path.GetTempPath(), "powerloom-gitignore-" + Guid.NewGuid().ToString("N"));

    [Fact]
    public async Task EnsureAsync_creates_the_file_with_the_block_and_writes_it_once()
    {
        var writer = Writer();

        Directory.CreateDirectory(root);
        Assert.True(await writer.EnsureAsync(root, CancellationToken.None));
        Assert.False(await writer.EnsureAsync(root, CancellationToken.None));

        var lines = (await File.ReadAllTextAsync(GitIgnorePath())).Split('\n', StringSplitOptions.RemoveEmptyEntries);

        Assert.Contains(".mcp.json", lines);
        Assert.Contains(".codex/config.toml", lines);
        Assert.Contains(".*.lock", lines);
    }

    [Theory]
    [InlineData("\n")]
    [InlineData("\r\n")]
    public async Task EnsureAsync_keeps_every_line_outside_the_block_and_brings_the_block_up_to_date(string newLine)
    {
        var before = "node_modules/" + newLine + "# mine" + newLine;
        var after = "*.log" + newLine;
        var stale = "# powerloom:begin (old)" + newLine + ".mcp.json" + newLine + "# powerloom:end" + newLine;

        await WriteAsync(before + stale + after);
        Assert.True(await Writer().EnsureAsync(root, CancellationToken.None));

        var text = await File.ReadAllTextAsync(GitIgnorePath());

        Assert.StartsWith(before, text);
        Assert.EndsWith(after, text);
        Assert.Contains(".codex/config.toml", text);
        Assert.Contains(".*.lock", text);
        Assert.DoesNotContain("(old)", text);
        Assert.Equal(1, text.Split("# powerloom:begin").Length - 1);
        Assert.False(await Writer().EnsureAsync(root, CancellationToken.None));
    }

    [Fact]
    public async Task EnsureAsync_appends_the_block_to_a_file_without_one_and_leaves_its_lines_alone()
    {
        await WriteAsync("bin/\nobj/");
        Assert.True(await Writer().EnsureAsync(root, CancellationToken.None));

        var text = await File.ReadAllTextAsync(GitIgnorePath());

        Assert.StartsWith("bin/\nobj/\n", text);
        Assert.Contains("# powerloom:begin", text);
        Assert.False(await Writer().EnsureAsync(root, CancellationToken.None));
    }

    [Fact]
    public async Task EnsureAsync_leaves_a_block_without_its_end_marker_alone()
    {
        var original = "# powerloom:begin (old)\n.mcp.json\n";

        await WriteAsync(original);

        Assert.False(await Writer().EnsureAsync(root, CancellationToken.None));
        Assert.Equal(original, await File.ReadAllTextAsync(GitIgnorePath()));
    }

    [Fact]
    public async Task EnsureAsync_writes_nothing_while_no_connection_is_configured()
    {
        var writer = new GitIgnoreFile(Options.Create(new McpOptions()));

        Directory.CreateDirectory(root);
        Assert.False(await writer.EnsureAsync(root, CancellationToken.None));
        Assert.False(File.Exists(GitIgnorePath()));
    }

    public void Dispose()
    {
        if (Directory.Exists(root))
            Directory.Delete(root, true);
    }

    private static GitIgnoreFile Writer()
    {
        return new GitIgnoreFile(Options.Create(new McpOptions { Url = "http://127.0.0.1:3110/mcp", Token = "test-token" }));
    }

    private string GitIgnorePath()
    {
        return Path.Combine(root, ".gitignore");
    }

    private Task WriteAsync(string text)
    {
        Directory.CreateDirectory(root);

        return File.WriteAllTextAsync(GitIgnorePath(), text);
    }
}
