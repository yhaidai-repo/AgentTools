using PowerLoom.Features.Agents.RunOutputs;

namespace PowerLoom.Api.Tests.Agents;

public sealed class ReviewAliasesTests
{
    [Theory]
    [InlineData("Blocked by {blocking}.")]
    [InlineData("Blocked by {unresolved}.")]
    public void Both_names_of_the_blocking_placeholder_get_the_count(string text)
    {
        var resolved = ReviewAliases.Resolve(text, [], 3);

        Assert.Equal("Blocked by 3.", resolved);
    }

    [Fact]
    public void New_comment_aliases_still_resolve_next_to_the_placeholder()
    {
        var resolved = ReviewAliases.Resolve("{unresolved} left, see new:1.", ["RC-1-002"], 2);

        Assert.Equal("2 left, see RC-1-002.", resolved);
    }
}
