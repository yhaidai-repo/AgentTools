using PowerLoom.Domain.Tasks.HumanSteps;
using PowerLoom.Domain.Tasks.HumanSteps.Models;

namespace PowerLoom.Api.Tests.Tasks;

// What a pbi.repos, pbi.skills or pbi.branch step asks for, read from a task's data and compared with what its PBI has.
public sealed class StepSatisfactionTests
{
    private const string Data = """
        {"steps":[
            {"action":"Repos","source":"powerloom","target":{"setting":"pbi.repos","adoId":7,"add":["PVS","PVS.Internal"],"remove":["Old"]}},
            {"action":"Skills","source":"powerloom","target":{"setting":"pbi.skills","adoId":7,"add":[{"name":"mobile","reason":"App work"}],"remove":[]}},
            {"action":"Branch","source":"powerloom","target":{"setting":"pbi.branch","adoId":7,"branch":"feature/7-x","base":"main"}},
            {"action":"Option","source":"powerloom","target":{"setting":"agent.option","agentId":"planning","key":"maxDepth","value":4}},
            {"action":"Open","source":"portal"}
        ]}
        """;

    [Fact]
    public void Each_step_reads_as_its_target_and_a_step_that_is_not_a_pbi_setting_reads_as_null()
    {
        var targets = PbiStepTargets.ReadAll(Data);

        Assert.Equal(("pbi.repos", 7, "PVS,PVS.Internal", "Old"), (targets[0]!.Setting, targets[0]!.AdoId, string.Join(",", targets[0]!.Add), string.Join(",", targets[0]!.Remove)));
        Assert.Equal(("pbi.skills", "mobile"), (targets[1]!.Setting, string.Join(",", targets[1]!.Add)));
        Assert.Equal(("pbi.branch", "feature/7-x", "main"), (targets[2]!.Setting, targets[2]!.Branch, targets[2]!.Base));
        Assert.Equal([null, null], targets.Skip(3));
        Assert.Empty(PbiStepTargets.ReadAll("""{"options":["a"]}"""));
        Assert.Empty(PbiStepTargets.ReadAll(null));
    }

    [Fact]
    public void A_repos_step_is_met_when_every_added_repo_is_there_and_no_removed_one_is()
    {
        var target = PbiStepTargets.ReadAll(Data)[0]!;

        Assert.Equal("PBI-7 repos include PVS, PVS.Internal; leave out Old", StepSatisfaction.NoteOf(target, Settings(repos: ["pvs", "PVS.Internal"])));
        Assert.Null(StepSatisfaction.NoteOf(target, Settings(repos: ["PVS"])));
        Assert.Null(StepSatisfaction.NoteOf(target, Settings(repos: ["PVS", "PVS.Internal", "Old"])));
        Assert.Null(StepSatisfaction.NoteOf(target, new Dictionary<int, PbiSettings>()));
    }

    [Fact]
    public void A_skills_step_is_met_by_name()
    {
        var target = PbiStepTargets.ReadAll(Data)[1]!;

        Assert.Equal("PBI-7 skills include mobile", StepSatisfaction.NoteOf(target, Settings(skills: ["mobile"])));
        Assert.Null(StepSatisfaction.NoteOf(target, Settings(skills: ["Mobile"])));
    }

    [Fact]
    public void A_branch_step_is_met_by_the_stored_branch_and_the_base_when_it_names_one()
    {
        var target = PbiStepTargets.ReadAll(Data)[2]!;

        Assert.Equal("PBI-7 work branch is feature/7-x from main", StepSatisfaction.NoteOf(target, Settings(branch: "feature/7-x", workBase: "main")));
        Assert.Null(StepSatisfaction.NoteOf(target, Settings(branch: "feature/7-x", workBase: "develop")));
        Assert.Null(StepSatisfaction.NoteOf(target, Settings(branch: "feature/7-y", workBase: "main")));
        Assert.Equal("PBI-7 work branch is feature/7-x", StepSatisfaction.NoteOf(target with { Base = null }, Settings(branch: "feature/7-x", workBase: "develop")));
    }

    private static Dictionary<int, PbiSettings> Settings(string[]? repos = null, string[]? skills = null, string? branch = null, string? workBase = null) =>
        new() { [7] = new PbiSettings((repos ?? []).ToHashSet(StringComparer.OrdinalIgnoreCase), (skills ?? []).ToHashSet(), branch, workBase) };
}
