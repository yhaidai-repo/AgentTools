using PowerLoom.Infrastructure.ChatLaunch;
using PowerLoom.Infrastructure.ChatLaunch.Models;

namespace PowerLoom.Api.Tests.Continue;

// The handoff note's short version is shown in the chat (user decision 2026-10-24); one too long for the link is left out.
public sealed class ClaudeDesktopLauncherTests
{
    private const string NotePath = "D:/pc/powerloom-backlog/test-vault/chats/pbi-1.md";

    [Fact]
    public void The_prompt_shows_the_note_s_short_version_after_the_steps()
    {
        var prompt = PromptOf(new ClaudeDesktopLauncher().Open(RequestWith("# Implement PBI-1\n\n## Start\n\n1. Brief me.")));

        Assert.StartsWith("Implement PBI-1\n1. Work in the vault D:/pc/work-projects: if it isn't this session's working folder, add it to the session. Read its AGENTS.md and follow it.\n2. Add these folders to this session: D:/pc/repos/POS.\n3. Read " + NotePath + " and follow its Start section. Its short version, for you and me:", prompt);
        Assert.EndsWith("\n\n---\n\n# Implement PBI-1\n\n## Start\n\n1. Brief me.", prompt);
    }

    [Fact]
    public void A_note_too_long_for_the_link_is_read_from_its_file()
    {
        var prompt = PromptOf(new ClaudeDesktopLauncher().Open(RequestWith(new string('x', 20_000))));

        Assert.EndsWith($"3. Read {NotePath} and follow its Start section.", prompt);
        Assert.DoesNotContain("xxx", prompt);
    }

    [Fact]
    public void Setup_installs_PowerLoom_s_chat_skills_where_Claude_reads_them()
    {
        var steps = new ClaudeDesktopLauncher().VaultSetupSteps("D:/vault", "D:/tools");
        var install = steps.Single(step => step.Contains("D:/tools/PowerLoom/skills/powerloom-delegate-work"));

        Assert.Contains("into ~/.claude/skills", install);
        Assert.Contains("D:/tools/PowerLoom/skills/powerloom-one-by-one", install);
        Assert.Contains("ask me before overwriting", install);
        Assert.True(steps.ToList().IndexOf(install) < steps.ToList().FindIndex(step => step.Contains("status_get")), "the skills are in place before the connection check");
    }

    private static ChatRequest RequestWith(string noteText)
    {
        return new ChatRequest("Implement PBI-1", [], "D:/pc/work-projects", ["D:/pc/repos/POS"], [], new ChatHandoff(NotePath, noteText));
    }

    private static string PromptOf(PowerLoom.Contracts.Outcome<OpenedChat> opened)
    {
        Assert.True(opened.Ok);

        return Uri.UnescapeDataString(opened.Value!.Url.Split("&q=")[1]);
    }
}
