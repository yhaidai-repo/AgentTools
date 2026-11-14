using PowerLoom.Features.Reviews.FixTask;
using PowerLoom.Features.Reviews.FixTask.Models;

namespace PowerLoom.Api.Tests.Reviews;

// What one fix task takes: the comments in order while their costs fit the budget. The costs come from the database (ReviewFixPlans).
public sealed class ReviewFixBudgetTests
{
    [Fact]
    public void The_comments_in_order_that_fit_are_taken_and_the_rest_are_left_for_the_next_task()
    {
        var candidates = Enumerable.Range(1, 20).Select(number => Candidate(number, 3_000)).ToList();
        var taken = ReviewFixBudget.Take(candidates);

        Assert.Equal(20, taken.Taken.Count + taken.LeftOut.Count);
        Assert.Equal(candidates.Take(20).Select(candidate => candidate.Id), taken.Taken.Concat(taken.LeftOut).Select(candidate => candidate.Id));
        Assert.Equal(ReviewFixBudget.Characters / 3_000, taken.Taken.Count);
        Assert.InRange(taken.Taken.Sum(candidate => candidate.Cost), 1, ReviewFixBudget.Characters);
    }

    [Fact]
    public void Everything_is_taken_when_it_fits_and_nothing_when_there_is_nothing()
    {
        var few = new[] { Candidate(1, 300), Candidate(2, 220) };

        Assert.Equal(2, ReviewFixBudget.Take(few).Taken.Count);
        Assert.Empty(ReviewFixBudget.Take(few).LeftOut);
        Assert.Empty(ReviewFixBudget.Take([]).Taken);
        Assert.Empty(ReviewFixBudget.Take([]).LeftOut);
    }

    [Fact]
    public void A_comment_that_would_not_fit_ends_the_task_even_when_a_later_one_is_small()
    {
        var candidates = new[] { Candidate(1, 59_000), Candidate(2, 2_000), Candidate(3, 100) };
        var taken = ReviewFixBudget.Take(candidates);

        Assert.Equal(["RC-1-001"], taken.Taken.Select(candidate => candidate.Id));
        Assert.Equal(["RC-1-002", "RC-1-003"], taken.LeftOut.Select(candidate => candidate.Id));
    }

    private static ReviewFixCandidate Candidate(int number, int cost) => new($"RC-1-{number:000}", cost);
}
