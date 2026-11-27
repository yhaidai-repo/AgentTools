namespace PowerLoom.Infrastructure.ChatLaunch;

// The skills a desktop chat needs from PowerLoom: the apps read only their own skills folder, and PowerLoom's chat tools
// only read a skill (skill_get), so the setup chat copies these from the repo's skills folder on the PC.
public static class ChatSkills
{
    private static readonly string[] Names = ["powerloom-delegate-work", "powerloom-one-by-one"];

    public static string SetupStep(string agentTools, string appSkillsFolder)
    {
        var folders = string.Join(" and ", Names.Select(name => $"{agentTools}/PowerLoom/skills/{name}"));

        return $"Install PowerLoom's chat skills: copy {folders} into {appSkillsFolder}. Skip a skill that is already there with the same files; ask me before overwriting one that differs. Then list what was copied, skipped and left as it was.";
    }
}
