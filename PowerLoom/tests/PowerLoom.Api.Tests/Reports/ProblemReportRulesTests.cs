using System.Text.Json.Nodes;
using PowerLoom.MailIntegration.Features.Reports;
using PowerLoom.MailIntegration.Features.Reports.Models;

namespace PowerLoom.Api.Tests.Reports;

public sealed class ProblemReportRulesTests
{
    [Fact]
    public void A_complete_report_is_read()
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text());

        Assert.True(content.Ok, content.Problem?.Detail);
        Assert.Equal(ProblemKind.AgentMisbehaviour, content.Value.Kind);
        Assert.Equal(ProblemSeverity.Major, content.Value.Severity);
        Assert.Equal(ProblemFrequency.Always, content.Value.Frequency);
        Assert.Equal(["Open PowerLoom", "Open the board"], content.Value.Steps);
        Assert.Equal("Reload the page.", content.Value.Workaround);
    }

    [Fact]
    public void The_workaround_and_the_steps_may_be_empty()
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report =>
        {
            report.Remove("workaround");
            report["steps"] = new JsonArray();
        }));

        Assert.True(content.Ok, content.Problem?.Detail);
        Assert.Null(content.Value.Workaround);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("{not json")]
    public void Something_that_is_not_a_report_object_is_refused(string? json)
    {
        var content = ProblemReportRules.ContentOf(json);

        Assert.Equal(400, content.Problem?.Status);
    }

    [Theory]
    [InlineData("vault")]
    [InlineData("actor")]
    [InlineData("title")]
    [InlineData("kind")]
    [InlineData("component")]
    [InlineData("severity")]
    [InlineData("whatIDid")]
    [InlineData("expected")]
    [InlineData("actual")]
    [InlineData("steps")]
    [InlineData("frequency")]
    [InlineData("diagnostics")]
    public void A_missing_or_null_field_is_refused(string field)
    {
        var missing = ProblemReportRules.ContentOf(SampleReport.Text(report => report.Remove(field)));
        var empty = ProblemReportRules.ContentOf(SampleReport.Text(report => report[field] = null));

        Assert.False(missing.Ok);
        Assert.False(empty.Ok);
    }

    [Theory]
    [InlineData("kind", "crash")]
    [InlineData("kind", "1")]
    [InlineData("kind", "bug, idea")]
    [InlineData("kind", "Bug")]
    [InlineData("kind", "AgentMisbehaviour")]
    [InlineData("severity", "critical")]
    [InlineData("severity", "major, minor")]
    [InlineData("frequency", "often")]
    public void A_choice_outside_its_list_is_refused(string field, string value)
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report[field] = value));

        Assert.False(content.Ok);
    }

    [Fact]
    public void A_choice_given_as_a_number_is_refused()
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report["severity"] = 0));

        Assert.False(content.Ok);
    }

    [Fact]
    public void A_field_the_report_does_not_have_is_refused()
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report["build"] = "invented"));

        Assert.Contains("build", content.Problem?.Detail);
    }

    [Fact]
    public void A_repeated_field_is_refused()
    {
        var json = SampleReport.Text().Replace("{\"vault\"", "{\"title\":\"First\",\"vault\"", StringComparison.Ordinal);

        var content = ProblemReportRules.ContentOf(json);

        Assert.False(content.Ok);
    }

    [Theory]
    [InlineData("title", 120)]
    [InlineData("component", 60)]
    [InlineData("actor", 100)]
    [InlineData("whatIDid", 4000)]
    [InlineData("expected", 4000)]
    [InlineData("actual", 4000)]
    [InlineData("workaround", 2000)]
    public void A_text_is_taken_up_to_its_limit_and_no_further(string field, int limit)
    {
        var atLimit = ProblemReportRules.ContentOf(SampleReport.Text(report => report[field] = new string('a', limit)));
        var past = ProblemReportRules.ContentOf(SampleReport.Text(report => report[field] = new string('a', limit + 1)));

        Assert.True(atLimit.Ok, atLimit.Problem?.Detail);
        Assert.Equal($"{field} is longer than {limit} characters.", past.Problem?.Detail);
    }

    [Theory]
    [InlineData("title", "Two\r\nlines")]
    [InlineData("component", "web\nBcc: someone@example.com")]
    [InlineData("whatIDid", "   ")]
    [InlineData("actual", "a\0b")]
    [InlineData("workaround", "a\0b")]
    public void A_blank_multi_line_or_unstorable_text_is_refused(string field, string value)
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report[field] = value));

        Assert.StartsWith(field, content.Problem?.Detail);
    }

    [Theory]
    [InlineData("title")]
    [InlineData("whatIDid")]
    public void A_text_with_half_of_a_surrogate_pair_is_refused(string field)
    {
        var json = SampleReport.Text(report => report[field] = "HERE").Replace("HERE", @"\ud800", StringComparison.Ordinal);

        var content = ProblemReportRules.ContentOf(json);

        Assert.Equal(400, content.Problem?.Status);
    }

    [Fact]
    public void More_than_20_steps_a_long_step_and_an_empty_step_are_refused()
    {
        var many = ProblemReportRules.ContentOf(SampleReport.Text(report => report["steps"] = Steps(Enumerable.Repeat("step", 21))));
        var atLimit = ProblemReportRules.ContentOf(SampleReport.Text(report => report["steps"] = Steps(Enumerable.Repeat(new string('a', 500), 20))));
        var tooLong = ProblemReportRules.ContentOf(SampleReport.Text(report => report["steps"] = Steps(["fine", new string('a', 501)])));
        var empty = ProblemReportRules.ContentOf(SampleReport.Text(report => report["steps"] = new JsonArray("fine", null)));

        Assert.Equal("At most 20 steps; this report has 21.", many.Problem?.Detail);
        Assert.True(atLimit.Ok, atLimit.Problem?.Detail);
        Assert.Equal("steps[1] is longer than 500 characters.", tooLong.Problem?.Detail);
        Assert.Equal("steps[1] is required.", empty.Problem?.Detail);
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("\"text\"")]
    [InlineData("42")]
    public void Diagnostics_must_be_an_object(string diagnostics)
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report["diagnostics"] = JsonNode.Parse(diagnostics)));

        Assert.Equal("diagnostics must be a JSON object.", content.Problem?.Detail);
    }

    [Fact]
    public void Diagnostics_larger_than_512_KB_are_refused()
    {
        var content = ProblemReportRules.ContentOf(SampleReport.Text(report => report["diagnostics"] = new JsonObject { ["log"] = new string('a', 512 * 1024) }));

        Assert.Equal("diagnostics is larger than 512 KB.", content.Problem?.Detail);
    }

    [Theory]
    [InlineData("""{"log":"a\u0000b"}""")]
    [InlineData("""{"a\u0000b":1}""")]
    [InlineData("""{"runs":[{"error":"\ud800"}]}""")]
    [InlineData("""{"size":1e999}""")]
    public void Diagnostics_the_database_would_refuse_are_refused(string diagnostics)
    {
        var json = SampleReport.Text(report => report["diagnostics"] = "HERE").Replace("\"HERE\"", diagnostics, StringComparison.Ordinal);

        var content = ProblemReportRules.ContentOf(json);

        Assert.Equal(400, content.Problem?.Status);
        Assert.StartsWith("diagnostics holds a value", content.Problem?.Detail);
    }

    [Fact]
    public void An_escaped_backslash_before_u0000_in_diagnostics_is_plain_text()
    {
        var json = SampleReport.Text(report => report["diagnostics"] = new JsonObject { ["log"] = """a literal \u0000 in a log line""" });

        var content = ProblemReportRules.ContentOf(json);

        Assert.True(content.Ok, content.Problem?.Detail);
    }

    private static JsonArray Steps(IEnumerable<string> steps) => new(steps.Select(step => (JsonNode?)JsonValue.Create(step)).ToArray());
}
