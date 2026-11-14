namespace PowerLoom.Features.Pbis.Notes.Templating;

// The templates a backlog vault can override: `_templates/<name>.md`. Their defaults are the files under Templates/ in this project.
public static class NoteTemplateNames
{
    public const string Pbi = "pbi";
    public const string Bug = "bug";
    public const string Task = "task";
    public const string HumanTask = "human-task";
    public const string Question = "question";
    public const string Finding = "finding";
    public const string Result = "result";

    public static readonly IReadOnlyList<string> All = [Pbi, Bug, Task, HumanTask, Question, Finding, Result];

    public static string PathOf(string name) => $"_templates/{name}.md";
}
