using System.Text.Json;
using PowerLoom.Domain.Tasks.HumanSteps;

namespace PowerLoom.Api.Tests.Tasks;

// The backend knows which PowerLoom settings a person's task step may target and the fields each needs; the controls are the apps'.
public sealed class HumanStepTargetsTests
{
    [Theory]
    [InlineData("""{"setting":"pbi.repos","adoId":39657,"add":["MobileApi"],"remove":[]}""")]
    [InlineData("""{"setting":"pbi.repos","adoId":39657,"remove":["Web"]}""")]
    [InlineData("""{"setting":"pbi.skills","adoId":39657,"add":[{"name":"mobile","reason":"App work"}],"remove":[]}""")]
    [InlineData("""{"setting":"pbi.branch","adoId":39657,"branch":"feature/39657-mobile","base":null}""")]
    [InlineData("""{"setting":"agent.option","agentId":"better-refinement","key":"maxTasksPerPbi","value":25}""")]
    [InlineData("""{"setting":"agent.budget","agentId":"planning","perRunUsd":3,"dailyUsd":null}""")]
    [InlineData("""{"setting":"page","page":"vault-repos"}""")]
    [InlineData("""{"setting":"page","page":"agent-config","agentId":"planning"}""")]
    [InlineData("""{"setting":"page","page":"pbi-branch","adoId":39657}""")]
    public void A_valid_target_passes(string target)
    {
        Assert.Null(HumanStepTargets.ProblemOf(Data(PowerLoomStep(target))));
    }

    [Theory]
    [InlineData("""{"setting":"agent.option","agentId":"planning","value":25}""")]
    [InlineData("""{"setting":"agent.option","agentId":"planning","key":"maxDepth","value":"4"}""")]
    [InlineData("""{"setting":"pbi.repos","add":["MobileApi"]}""")]
    [InlineData("""{"setting":"pbi.repos","adoId":39657}""")]
    [InlineData("""{"setting":"pbi.skills","adoId":39657,"add":[{"name":"mobile"}]}""")]
    [InlineData("""{"setting":"pbi.branch","adoId":39657}""")]
    [InlineData("""{"setting":"agent.budget","agentId":"planning"}""")]
    [InlineData("""{"setting":"agent.budget","agentId":"planning","perRunUsd":-1}""")]
    [InlineData("""{"setting":"page","page":"somewhere"}""")]
    [InlineData("""{"setting":"page","page":"agent-config"}""")]
    [InlineData("""{"setting":"pbi.title","adoId":1}""")]
    [InlineData("""{"adoId":1}""")]
    [InlineData("""["pbi.repos"]""")]
    public void A_target_with_an_unknown_setting_or_a_missing_or_ill_typed_field_is_refused(string target)
    {
        var problem = HumanStepTargets.ProblemOf(Data(PowerLoomStep(target)));

        Assert.Equal(400, problem?.Status);
        Assert.StartsWith("Step 1: ", problem?.Detail);
    }

    [Fact]
    public void A_powerloom_step_needs_a_target_and_a_target_needs_the_powerloom_source_and_the_step_number_is_named()
    {
        var withoutTarget = HumanStepTargets.ProblemOf(Data("""{"action":"Open","source":"portal"}""", """{"action":"Add","source":"powerloom"}"""));
        var onPortal = HumanStepTargets.ProblemOf(Data("""{"action":"Open","source":"portal","target":{"setting":"page","page":"vault-repos"}}"""));

        Assert.Equal("Step 2: source powerloom needs a target.", withoutTarget?.Detail);
        Assert.Equal("Step 1: a target needs source powerloom.", onPortal?.Detail);
    }

    [Fact]
    public void Steps_without_targets_and_data_without_steps_pass()
    {
        Assert.Null(HumanStepTargets.ProblemOf(Data("""{"action":"Open","source":"portal","target":null}""")));
        Assert.Null(HumanStepTargets.ProblemOf(JsonDocument.Parse("""{"options":["a","b"]}""").RootElement));
        Assert.Null(HumanStepTargets.ProblemOf(JsonDocument.Parse("null").RootElement));
    }

    [Fact]
    public void A_task_has_a_target_when_one_of_its_steps_carries_one()
    {
        Assert.True(HumanStepTargets.HasTarget(Data("""{"action":"Open","source":"portal"}""", PowerLoomStep("""{"setting":"page","page":"vault-repos"}""")).GetRawText()));
        Assert.False(HumanStepTargets.HasTarget(Data("""{"action":"Open","source":"portal","target":null}""").GetRawText()));
        Assert.False(HumanStepTargets.HasTarget("""{"options":["a"]}"""));
        Assert.False(HumanStepTargets.HasTarget(null));
    }

    private static string PowerLoomStep(string target) => $$"""{"action":"Change it","source":"powerloom","resource":"PowerLoom","target": {{target}} }""";

    private static JsonElement Data(params string[] steps) => JsonDocument.Parse($$"""{"steps":[{{string.Join(",", steps)}}]}""").RootElement;
}
