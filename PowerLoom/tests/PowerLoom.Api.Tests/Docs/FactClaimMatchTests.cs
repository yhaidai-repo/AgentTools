using PowerLoom.Features.Docs.Facts;

namespace PowerLoom.Api.Tests.Docs;

// Which claims count as the same proposal. The real duplicate pair (Q-042 and Q-045 of the work vault, read 2026-12-13) is the calibration:
// reworded, it shares 6 of 24 words (0.25), under the 0.8 of near-identical text, so only the shared symbol HmoInfo.IsExpired links them.
public sealed class FactClaimMatchTests
{
    private const string Q042 = "PVS Verification deltas don't read HmoInfo.IsExpired; its readers are the Facade (MedicareResponseClientServiceBase captions and ActiveInsurancePlanMessages) and the AutoMapper map to the public API";
    private const string Q045 = "PVS Medicare HMO deltas don't read HmoInfo.IsExpired: no code in PVS.BLL.MainLogic references IsExpired on insurance rows";
    private const string SameSymbolOtherClaim = "HmoInfo.IsExpired is set by the importer from the HMO feed when the plan end date passes";

    [Fact]
    public void The_real_duplicate_pair_is_the_same_proposal_in_both_directions()
    {
        Assert.Equal(0.25, FactClaimMatch.WordOverlap(Q042, Q045));
        Assert.True(FactClaimMatch.IsSame(Q042, Q045));
        Assert.True(FactClaimMatch.IsSame(Q045, Q042));
    }

    [Fact]
    public void A_different_claim_about_the_same_symbol_is_not_the_same_proposal()
    {
        Assert.True(FactClaimMatch.WordOverlap(Q042, SameSymbolOtherClaim) < FactClaimMatch.SharedSymbolWordOverlap);
        Assert.False(FactClaimMatch.IsSame(Q042, SameSymbolOtherClaim));
        Assert.False(FactClaimMatch.IsSame(Q045, SameSymbolOtherClaim));
    }

    [Fact]
    public void Text_that_differs_only_in_case_and_punctuation_is_the_same()
    {
        Assert.True(FactClaimMatch.IsSame("Orders are archived nightly after thirty days", "Orders ARE archived nightly, after thirty days!"));
    }

    [Fact]
    public void Nearly_identical_words_are_the_same_without_a_symbol()
    {
        var first = "Orders are archived nightly after thirty days of inactivity by the job";
        var second = "Orders are archived nightly after thirty days of inactivity by the batch";

        Assert.True(FactClaimMatch.WordOverlap(first, second) < FactClaimMatch.NearlyEqualWordOverlap);
        Assert.False(FactClaimMatch.IsSame(first, second));
        Assert.True(FactClaimMatch.IsSame(first + " run", second + " run"));
    }

    [Fact]
    public void A_shared_symbol_links_a_reworded_claim_whatever_its_case()
    {
        var first = "Orders are archived nightly by OrderArchiver.Run after thirty days";
        var second = "orderarchiver.run archives orders nightly after thirty days of inactivity";
        var withoutSymbol = "Orders are archived nightly by the archiver after thirty days";

        Assert.True(FactClaimMatch.IsSame(first, second));
        Assert.False(FactClaimMatch.IsSame(withoutSymbol, second));
    }

    [Fact]
    public void A_symbol_with_a_double_colon_counts_like_one_with_a_dot()
    {
        Assert.True(FactClaimMatch.IsSame("Order::Archive runs nightly for old orders", "Order::archive removes stale orders nightly for the shop"));
    }

    [Fact]
    public void A_file_name_is_not_a_symbol()
    {
        var first = "The archive job reads Orders.cs settings before running nightly";
        var second = "The archive job reads Orders.cs settings before running weekly";

        Assert.False(FactClaimMatch.IsSame(first, second));
        Assert.True(FactClaimMatch.IsSame(first.Replace("Orders.cs", "Orders.Settings"), second.Replace("Orders.cs", "Orders.Settings")));
    }

    [Fact]
    public void An_abbreviation_with_dots_is_not_a_symbol()
    {
        Assert.False(FactClaimMatch.IsSame("Prefer a retry policy, e.g. exponential backoff for flaky imports", "Prefer a retry policy, e.g. fixed delay for flaky exports"));
    }

    [Fact]
    public void Claims_that_share_words_but_no_symbol_stay_apart()
    {
        Assert.False(FactClaimMatch.IsSame("Carts expire after a day in the shop", "Sessions expire after a day in the shop"));
    }

    [Fact]
    public void Claims_in_other_scripts_are_compared_by_their_words()
    {
        var first = "Заказы архивируются каждую ночь через тридцать дней";
        var second = "Платежи возвращаются каждую неделю через десять дней";

        Assert.True(FactClaimMatch.IsSame(first, first.ToUpperInvariant()));
        Assert.False(FactClaimMatch.IsSame(first, second));
    }
}
