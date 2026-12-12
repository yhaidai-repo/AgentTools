using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using PowerLoom.Infrastructure.Mcp;
using PowerLoom.Infrastructure.Vaults;

namespace PowerLoom.Features.Vaults.Add;

// The vault's .gitignore keeps what PowerLoom writes into a vault out of its git history: the MCP connection files hold the
// bearer token in plain text, and the note lock files (`.<note>.lock`) stay next to their notes. Only the block between the two
// marker lines is PowerLoom's: it is added or brought up to date, every other line stays. A block whose end marker is missing is left alone.
public sealed class GitIgnoreFile(IOptions<McpOptions> options)
{
    public const string FileName = ".gitignore";
    private const string BeginMarker = "# powerloom:begin (managed by PowerLoom, edits inside are overwritten)";
    private const string EndMarker = "# powerloom:end";
    private static readonly string[] Ignored = [McpConnectionFile.FileName, CodexConfigFile.FileName, ".*.lock"];
    private static readonly Regex Block = new(@"^# powerloom:begin[^\r\n]*(?:\r\n|\n|\r)[\s\S]*?^# powerloom:end[^\r\n]*(?:\r\n|\n|\r|\z)", RegexOptions.Multiline | RegexOptions.CultureInvariant);

    // True when the file was written (created, or its block changed). Nothing is written while no MCP connection is configured.
    public async Task<bool> EnsureAsync(string root, CancellationToken cancellation)
    {
        if (!options.Value.IsConfigured)
            return false;

        var path = ContainedPath.Of(root, FileName);
        var text = File.Exists(path) ? await File.ReadAllTextAsync(path, cancellation) : "";
        var updated = WithBlock(text);

        if (updated == text)
            return false;

        await File.WriteAllTextAsync(path, updated, cancellation);

        return true;
    }

    private static string WithBlock(string text)
    {
        var newLine = text.Contains("\r\n", StringComparison.Ordinal) ? "\r\n" : "\n";
        var block = string.Join(newLine, [BeginMarker, .. Ignored, EndMarker]) + newLine;

        if (Block.IsMatch(text))
            return Block.Replace(text, _ => block, 1);

        return text.Contains("# powerloom:begin", StringComparison.Ordinal) ? text : Append(text, block, newLine);
    }

    private static string Append(string text, string block, string newLine)
    {
        if (text.Length == 0)
            return block;

        var ended = text.EndsWith('\n') || text.EndsWith('\r') ? text : text + newLine;

        return ended + newLine + block;
    }
}
