using PowerLoom.Contracts;
using PowerLoom.Infrastructure.ChatLaunch.Models;

namespace PowerLoom.Infrastructure.ChatLaunch;

// Claude desktop's Code tab. Its link takes one folder and a prompt only, so the prompt asks the chat to add the other
// folders itself.
public sealed class ClaudeDesktopLauncher : IChatLauncher
{
    public const string LauncherId = "claude-desktop";

    // The claude:// link cuts the prompt at about 14,000 characters (Claude docs, 2026-10-05).
    private const int PromptMax = 14_000;

    // Raise it with every new or changed setup step, and give that step the new number.
    private const int CurrentSetupVersion = 2;

    public string Id => LauncherId;

    public string Label => "Claude";

    public int SetupVersion => CurrentSetupVersion;

    public Outcome<OpenedChat> Open(ChatRequest request)
    {
        var prompt = ChatPrompt.Build(request, "Add these folders to this session", PromptMax);

        if (prompt.Length > PromptMax)
            return Outcome<OpenedChat>.Failure(Problem.Invalid($"The prompt has {prompt.Length} characters; a claude:// link takes about {PromptMax}."));

        if (request.Destination is { } destination)
        {
            if (destination.Launcher != Id || !destination.ConversationId.StartsWith("local_", StringComparison.Ordinal) || !Guid.TryParseExact(destination.ConversationId[6..], "D", out _))
                return Outcome<OpenedChat>.Failure(Problem.Invalid("Choose an existing local Claude conversation from the list."));

            return Outcome<OpenedChat>.Success(new OpenedChat($"claude://code/continue?session={Uri.EscapeDataString(destination.ConversationId)}", prompt));
        }

        return Outcome<OpenedChat>.Success(new OpenedChat($"claude://code/new?folder={Uri.EscapeDataString(request.Folder)}&q={Uri.EscapeDataString(prompt)}"));
    }

    // Claude Code learns vaults through hooks (VaultUsage logs note reads, VaultCapture saves drafts before the context
    // is compacted, VaultLint checks written notes); they find a vault by its own files, so no vault list is kept.
    // CLAUDE.md is Claude's entry to the vault's rules, so it is Claude's to create.
    public IReadOnlyList<VaultSetupStep> VaultSetupSteps(string vaultFolder, string agentTools)
    {
        return
        [
            new(1, $"Create {vaultFolder}/CLAUDE.md unless it exists, with exactly: \"# Docs vault\", an empty line, \"Follow @AGENTS.md for every change in this folder. Be short.\""),
            new(1, $"Make sure ~/.claude/settings.json has these two hooks, adding only what is missing: a PostToolUse hook with matcher \"Read|Edit|MultiEdit|Write|Grep|Bash|PowerShell\" running pwsh -NoProfile -NonInteractive -File \"{agentTools}/VaultUsage/Adapters/ClaudeCode/Invoke-ClaudeHook.ps1\", and a Stop hook running pwsh -NoProfile -NonInteractive -File \"{agentTools}/VaultCapture/Adapters/ClaudeCode/Invoke-ContextLimitHook.ps1\"."),
            new(2, $"Make sure ~/.claude/settings.json also has a PostToolUse hook with matcher \"Write|Edit|MultiEdit\" and timeout 30 running pwsh -NoProfile -NonInteractive -File \"{agentTools}/VaultLint/Adapters/ClaudeCode/Invoke-LintHook.ps1\", adding it only if missing; if a hook already runs Invoke-LintHook.ps1 differently, show me and ask before changing it."),
            new(2, $"If {vaultFolder} is a git repository, install its pre-commit lint hook: run pwsh -NoProfile -NonInteractive -File \"{agentTools}/VaultLint/Adapters/Git/Install-PreCommitHook.ps1\" -VaultRoot \"{vaultFolder}\". It writes .git/hooks/pre-commit only when there is none or it is PowerLoom's own. If it reports another hook, show me that hook and ask; only after my yes run it again with -Replace."),
            new(1, ChatSkills.SetupStep(agentTools, "~/.claude/skills")),
            new(1, $"Claude Code asks whether to use the \"powerloom\" MCP server that {vaultFolder}/.mcp.json lists (PowerLoom writes that entry): allow it, then call its status_get tool once; an answer with PowerLoom's state means the vault's chats reach PowerLoom."),
        ];
    }

    // CLAUDE.md is the only step that writes into the vault and PowerLoom doesn't create it, so it shows the chat ran.
    public bool IsVaultSetUp(string vaultFolder) => File.Exists(Path.Combine(vaultFolder, "CLAUDE.md"));
}
