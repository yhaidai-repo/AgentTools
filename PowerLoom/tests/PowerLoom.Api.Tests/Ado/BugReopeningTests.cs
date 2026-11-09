using PowerLoom.Domain.Pbis;

namespace PowerLoom.Api.Tests.Ado;

public sealed class BugReopeningTests
{
    [Theory]
    [InlineData("Resolved", "Active", true)]
    [InlineData("Closed", "New", true)]
    [InlineData("Done", "Active", true)]
    [InlineData("Removed", "New", true)]
    [InlineData("Active", "Resolved", false)]
    [InlineData("New", "Active", false)]
    [InlineData("Resolved", "Closed", false)]
    public void A_bug_is_reopened_when_it_goes_from_a_finished_state_to_an_open_one(string previous, string state, bool reopened)
    {
        Assert.Equal(reopened, BugReopening.IsReopened(previous, state));
    }
}
