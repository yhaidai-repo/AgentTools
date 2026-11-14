using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Tasks;

public sealed class TaskActionsTests
{
    [Fact]
    public void The_actions_are_the_eight_task_types_under_the_labels_people_use()
    {
        Assert.Equal(["Refine", "Research", "Plan", "Implement", "Test", "Review", "Demonstrate", "Document", "Fix"], TaskActions.All.Select(action => action.Label));
        Assert.Equal(["refinement", "research", "planning", "implement", "test", "review", "demonstration", "docs", "fix"], TaskActions.All.Select(action => action.Kind));
    }

    [Theory]
    [InlineData("refinement")]
    [InlineData("planning")]
    [InlineData("design")]
    [InlineData("vault-review")]
    [InlineData("meeting")]
    [InlineData("security-review")]
    public void An_action_a_system_task_and_a_type_an_agent_added_are_tasks(string kind)
    {
        Assert.True(TaskActions.IsTask(kind));
    }

    [Theory]
    [InlineData("question")]
    [InlineData("human")]
    [InlineData("finding")]
    [InlineData("research-result")]
    [InlineData("test-report")]
    [InlineData("demonstration-result")]
    public void A_question_a_finding_a_human_task_and_a_result_are_other_items(string kind)
    {
        Assert.False(TaskActions.IsTask(kind));
    }
}
