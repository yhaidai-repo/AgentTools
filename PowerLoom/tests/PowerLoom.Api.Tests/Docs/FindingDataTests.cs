using PowerLoom.Features.Docs.Records.Models;

namespace PowerLoom.Api.Tests.Docs;

public sealed class FindingDataTests
{
    [Fact]
    public void Evidence_given_as_strings_is_read_as_is()
    {
        var data = FindingData.Parse("""{"type":"issue","project":"shop","evidence":["RUN-812","shop/orders.md"]}""");

        Assert.Equal(["RUN-812", "shop/orders.md"], data!.Evidence!);
    }

    [Fact]
    public void Evidence_given_as_objects_is_read_as_reference_and_note()
    {
        var data = FindingData.Parse("""{"type":"question","project":"shop","evidence":[{"source":"agent","ref":"RT-39657-005","note":"the refinement"},{"source":"agent","ref":"RUN-9"}]}""");

        Assert.Equal(["RT-39657-005: the refinement", "RUN-9"], data!.Evidence!);
    }

    [Fact]
    public void Evidence_mixing_strings_and_objects_keeps_its_order()
    {
        var data = FindingData.Parse("""{"type":"issue","project":"shop","evidence":["RUN-1",{"ref":"RUN-2","note":"later"},{"note":"only a note"}]}""");

        Assert.Equal(["RUN-1", "RUN-2: later", "only a note"], data!.Evidence!);
    }

    [Fact]
    public void A_finding_without_evidence_has_none()
    {
        var data = FindingData.Parse("""{"type":"issue","project":"shop"}""");

        Assert.Null(data!.Evidence);
    }
}
