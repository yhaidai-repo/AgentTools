using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Pbis.Notes.Models;

namespace PowerLoom.Api.Tests.Pbis;

// The design note shows the estimate its run recorded with record_estimate; design may skip estimating.
public sealed class DesignNoteRendererTests
{
    [Fact]
    public void A_design_that_estimated_shows_both_values_and_the_basis()
    {
        var estimate = new EstimateNote("design", 1140, 12m, 3.5m, 3, "medium", "two services change");

        var text = DesignNoteRenderer.Render(Note(estimate), "");

        Assert.Contains("## Estimate\n\n| Human h | Agent h | Complexity | Confidence |\n|---|---|---|---|\n| 12 | 3.5 | 3/5 | medium |\n\nBasis: two services change", text);
    }

    [Fact]
    public void An_estimate_with_stages_lists_them_in_the_design_note_and_the_estimate_line()
    {
        var estimate = new EstimateNote("planning", null, 12m, 3m, null, null, "two services change", [new EstimateStage("implement", 2.5m, 0.5m), new EstimateStage("review", 0.5m, 1m)], 1.5m);

        var design = DesignNoteRenderer.Render(Note(estimate), "");
        var line = PbiEstimates.Text(estimate);

        Assert.Contains("| Human h | Agent h | You h | Complexity | Confidence |\n|---|---|---|---|---|\n| 12 | 3 | 1.5 | –/5 | – |", design);
        Assert.Contains("Basis: two services change\n\n- implement: 2.5 h agent / 0.5 h you\n- review: 0.5 h agent / 1 h you", design);
        Assert.Equal("12 h human, 3 h agent, 1.5 h you (planning): two services change\n\n- implement: 2.5 h agent / 0.5 h you\n- review: 0.5 h agent / 1 h you", line);
    }

    [Fact]
    public void A_design_that_skipped_estimating_points_at_the_pbi_note()
    {
        var text = DesignNoteRenderer.Render(Note(null), "");

        Assert.Contains("## Estimate\n\nNot estimated in this run: the PBI note shows the PBI's latest estimate.", text);
    }

    [Fact]
    public void An_estimate_line_marks_a_refinement_estimate_without_agent_hours()
    {
        var estimate = new EstimateNote("refinement", null, 6m, null, null, null, "one form");

        Assert.Equal("6 h human, agent h not given (refinement): one form", PbiEstimates.Text(estimate));
    }

    [Fact]
    public void The_design_note_and_the_index_end_with_the_marker_and_the_users_notes()
    {
        var design = DesignNoteRenderer.Render(Note(null), "## Notes\n\nmine\n");
        var index = BacklogIndexRenderer.Render([], "## Notes\n\nmine\n");

        Assert.EndsWith("\n\n<!-- powerloom:user-notes -->\n## Notes\n\nmine\n", design);
        Assert.EndsWith("\n\n<!-- powerloom:user-notes -->\n## Notes\n\nmine\n", index);
    }

    private static DesignNote Note(EstimateNote? estimate) =>
        new(36756, 1, 1140, new DateTime(2026, 10, 18, 0, 0, 0, DateTimeKind.Utc), "Map the key to the vendor name.", [], [], [], [], [], estimate);
}
