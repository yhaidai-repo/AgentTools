using PowerLoom.Features.Docs.Records;
using PowerLoom.Features.Docs.Records.Models;

namespace PowerLoom.Api.Tests.Docs;

public sealed class FindingRecordTextTests
{
    [Fact]
    public void A_finding_with_its_parts_gives_the_register_the_text_impact_action_and_evidence()
    {
        var data = new FindingData("issue", "shop", null, null, Impact: "Those orders stay open.", Action: "Archive them after 30 days.", Evidence: ["RUN-812", "shop/orders/expiry.md"]);

        var text = FindingRecordText.Of("OrderArchiver skips orders without an expiry.", data);

        Assert.Equal("OrderArchiver skips orders without an expiry.\n\n**Impact:** Those orders stay open.\n\n**Suggested action:** Archive them after 30 days.\n\n**Evidence:** RUN-812, shop/orders/expiry.md", text);
    }

    [Fact]
    public void A_finding_from_before_the_parts_gives_its_text_as_it_was()
    {
        var data = new FindingData("question", "shop", ["7 days"], null);

        Assert.Equal("Archive after how long?", FindingRecordText.Of("Archive after how long?", data));
    }

    [Fact]
    public void A_blank_part_or_empty_evidence_is_left_out()
    {
        var data = new FindingData("issue", "shop", null, null, Impact: "  ", Action: "Fix it.", Evidence: [" "]);

        Assert.Equal("It breaks.\n\n**Suggested action:** Fix it.", FindingRecordText.Of("It breaks.", data));
    }
}
