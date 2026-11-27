namespace PowerLoom.Infrastructure.Skills;

public sealed class SkillsOptions
{
    public const string Section = "Skills";

    // The skill folders in the order the agent-runner searches them (SKILL_FOLDERS): the first folder with
    // `<name>/SKILL.md` wins. The user's root among them stands for the folders Settings → Agents switches on.
    public List<string> Folders { get; set; } = [];

    // PowerLoom's own skills, mounted from the repo; writable, as the user's root is.
    public string Editable { get; set; } = "";

    // The user's skills root (SKILLS_PATH, chosen at install), writable; empty = this install has none.
    public string UserRoot { get; set; } = "";

    // PowerLoom's own skills as this image ships them (copied in at build, not mounted); empty = no refresh at start.
    public string Shipped { get; set; } = "";
}
