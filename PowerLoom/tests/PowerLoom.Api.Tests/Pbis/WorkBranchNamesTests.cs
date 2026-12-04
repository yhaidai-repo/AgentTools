using PowerLoom.Domain.Pbis;

namespace PowerLoom.Api.Tests.Pbis;

// The work branch naming policy of the powerloom-create-branch skill: <type>/<id>-<short-description>, the description in the title's case.
public sealed class WorkBranchNamesTests
{
    [Theory]
    [InlineData("Export orders as CSV", "Export-orders-CSV")]
    [InlineData("The login page & the sign-up page", "login-page-sign-up-page")]
    [InlineData("Show the customer's history in one place, with filters and an export", "Show-customers-history-one-place")]
    [InlineData("Supercalifragilisticexpialidociousandevenlongerwordshere", "Supercalifragilisticexpialidociousandeve")]
    [InlineData("An internationalization-and-localization overhaul", "internationalization-localization")]
    [InlineData("#123: Fix (urgent)", "Fix-urgent")]
    [InlineData("#36973 #587644 DC Medicaid R&B restore previous logic", "DC-Medicaid-RB-restore-previous")]
    [InlineData("Release 2026 hot-fix", "Release-2026-hot-fix")]
    [InlineData("Upgrade to .NET 8", "Upgrade-NET-8")]
    [InlineData("The And Of", "The-And-Of")]
    [InlineData("!!!", "")]
    public void The_slug_is_a_few_words_of_the_title_in_their_case_joined_with_dashes_without_other_ids(string title, string slug)
    {
        Assert.Equal(slug, WorkBranchNames.Slug(title));
    }

    [Fact]
    public void The_slug_is_never_longer_than_forty_characters_and_never_the_whole_of_a_long_title()
    {
        const string title = "Allow administrators to configure notification preferences for every department separately";

        var slug = WorkBranchNames.Slug(title);

        Assert.True(slug.Length <= 40);
        Assert.Equal("Allow-administrators-configure", slug);
    }

    [Fact]
    public void The_skills_name_examples_come_out_as_the_skill_writes_them()
    {
        Assert.Equal("feature/26885-Transactions-management-feature", WorkBranchNames.Build(26885, "Product Backlog Item", "Transactions management feature"));
        Assert.Equal("feature/36973-DC-Medicaid-RB-restore-move", WorkBranchNames.Build(36973, "Product Backlog Item", "DC Medicaid R&B restore, move #30255 logic"));
    }

    [Theory]
    [InlineData("Bug", "bugfix")]
    [InlineData("bug", "bugfix")]
    [InlineData("Product Backlog Item", "feature")]
    [InlineData("Task", "feature")]
    [InlineData("User Story", "feature")]
    public void The_type_is_bugfix_for_a_bug_and_feature_otherwise(string itemType, string type)
    {
        Assert.Equal(type, WorkBranchNames.TypeFor(itemType));
    }

    [Fact]
    public void The_name_is_type_id_and_slug_and_a_given_type_wins()
    {
        Assert.Equal("feature/12345-Short-title", WorkBranchNames.Build(12345, "Product Backlog Item", "Short title"));
        Assert.Equal("bugfix/12346-Crash-save", WorkBranchNames.Build(12346, "Bug", "Crash on save"));
        Assert.Equal("improvement/12345-Short-title", WorkBranchNames.Build(12345, "Bug", "Short title", WorkBranchNames.Improvement));
        Assert.Equal("feature/7-work", WorkBranchNames.Build(7, "Product Backlog Item", "???"));
        Assert.Equal("feature/36973-DC-Medicaid-587644-restore", WorkBranchNames.Build(36973, "Product Backlog Item", "36973 DC Medicaid 587644 restore"));
    }

    [Theory]
    [InlineData("feature/12345-short-title")]
    [InlineData("improvement/12345-x")]
    [InlineData("bugfix/12345-crash-on-save-2")]
    [InlineData("feature/12345-Admin-Area-Facility-Free-Trial")]
    [InlineData("feature/12345-Mixed-Case")]
    public void A_branch_that_follows_the_policy_for_its_item_has_no_problem(string branch)
    {
        Assert.Null(WorkBranchNames.PolicyProblem(branch, 12345, 12345));
    }

    [Theory]
    [InlineData("")]
    [InlineData("powerloom/pbi-12345")]
    [InlineData("hotfix/12345-x")]
    [InlineData("feature/12345")]
    [InlineData("feature/12345-")]
    [InlineData("Feature/12345-x")]
    [InlineData("feature/12345-R&B")]
    [InlineData("feature/12345-two--dashes")]
    [InlineData("feature/12345-with space")]
    [InlineData("feature/12345-x/y")]
    [InlineData("feature/99-other-item")]
    public void A_branch_that_breaks_the_policy_or_names_another_item_is_a_problem(string branch)
    {
        Assert.NotNull(WorkBranchNames.PolicyProblem(branch, 12345, 12345));
    }

    [Fact]
    public void Only_the_policy_types_are_branch_types()
    {
        Assert.All(WorkBranchNames.Types, type => Assert.Null(WorkBranchNames.TypeProblem(type)));
        Assert.NotNull(WorkBranchNames.TypeProblem("hotfix"));
        Assert.NotNull(WorkBranchNames.TypeProblem("Feature"));
    }
}
