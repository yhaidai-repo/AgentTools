using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Api.Tests.Forms;

public sealed class FormAnswerCheckTests
{
    private static readonly DateTime At = new(2026, 11, 12, 9, 30, 0, DateTimeKind.Utc);

    private static readonly AnswerForm Form = AnswerForms.Parse(JsonNode.Parse("""
        {"fields":[
          {"id":"decision","label":"Approve the plan?","kind":"buttons","options":["approve","changes"]},
          {"id":"env","label":"Environment","kind":"select","options":["dev","stage","prod"],"default":"stage"},
          {"id":"teams","label":"Teams","kind":"multiselect","options":["a","b","c"]},
          {"id":"notify","label":"Notify","kind":"switch"},
          {"id":"sure","label":"I checked","kind":"checkbox","required":true},
          {"id":"days","label":"Days","kind":"number","required":true},
          {"id":"why","label":"Why","kind":"text"}
        ]}
        """)).Value!;

    [Fact]
    public void Valid_answers_are_stored_by_field_with_the_default_for_a_field_left_out_and_the_comment()
    {
        var answer = Check("""{"decision":"approve","teams":["c","a"],"notify":false,"sure":true,"days":14,"why":"  looks right  "}""", "  Ship it.  ");

        Assert.True(answer.Ok, answer.Problem?.Detail);
        Assert.Equal("approve", answer.Value.Values["decision"]!.GetValue<string>());
        Assert.Equal("stage", answer.Value.Values["env"]!.GetValue<string>());
        Assert.Equal(["a", "c"], answer.Value.Values["teams"]!.AsArray().Select(item => item!.GetValue<string>()));
        Assert.False(answer.Value.Values["notify"]!.GetValue<bool>());
        Assert.Equal(14, answer.Value.Values["days"]!.GetValue<double>());
        Assert.Equal("looks right", answer.Value.Values["why"]!.GetValue<string>());
        Assert.Equal(("Ship it.", "human", At), (answer.Value.Comment, answer.Value.By, answer.Value.At));
    }

    [Theory]
    [InlineData("""{"sure":true,"days":1}""", "\"Approve the plan?\" is required")]
    [InlineData("""{"decision":"approve","days":1}""", "\"I checked\" is required")]
    [InlineData("""{"decision":"approve","sure":false,"days":1}""", "\"I checked\" is required")]
    [InlineData("""{"decision":"approve","sure":true}""", "\"Days\" is required")]
    [InlineData("""{"decision":"maybe","sure":true,"days":1}""", "no option \"maybe\"")]
    [InlineData("""{"decision":"approve","env":"qa","sure":true,"days":1}""", "no option \"qa\"")]
    [InlineData("""{"decision":"approve","teams":["z"],"sure":true,"days":1}""", "no option \"z\"")]
    [InlineData("""{"decision":"approve","teams":"a","sure":true,"days":1}""", "needs a list of options")]
    [InlineData("""{"decision":"approve","notify":"yes","sure":true,"days":1}""", "needs true or false")]
    [InlineData("""{"decision":"approve","sure":true,"days":"ten"}""", "needs a number")]
    [InlineData("""{"decision":"approve","sure":true,"days":1,"why":5}""", "needs a text")]
    [InlineData("""{"decision":"approve","sure":true,"days":1,"nope":1}""", "\"nope\" is not a field of this form")]
    public void An_answer_that_breaks_the_form_is_refused_with_the_field_named(string answers, string expected)
    {
        var answer = Check(answers, null);

        Assert.False(answer.Ok);
        Assert.Equal(400, answer.Problem!.Status);
        Assert.Contains(expected, answer.Problem.Detail);
    }

    [Fact]
    public void The_comment_is_optional_trimmed_and_capped()
    {
        var none = Check("""{"decision":"approve","sure":true,"days":1}""", "   ");
        var tooLong = Check("""{"decision":"approve","sure":true,"days":1}""", new string('x', FormLimits.MaxCommentChars + 1));

        Assert.Null(none.Value!.Comment);
        Assert.Contains("longer than 4000", tooLong.Problem!.Detail);
    }

    [Fact]
    public void An_answer_is_empty_without_a_value_or_a_comment_and_a_default_alone_does_not_count()
    {
        Assert.True(FormAnswerChecker.IsEmpty(null, null));
        Assert.True(FormAnswerChecker.IsEmpty(JsonNode.Parse("""{"why":"  "}""")!.AsObject(), " "));
        Assert.False(FormAnswerChecker.IsEmpty(null, "a comment"));
        Assert.False(FormAnswerChecker.IsEmpty(JsonNode.Parse("""{"notify":false}""")!.AsObject(), null));
    }

    [Fact]
    public void A_text_answer_may_be_a_long_paste_and_a_step_form_takes_answers_by_step()
    {
        var steps = AnswerForms.Read("""{"steps":[{"action":"Run the query"},{"action":"Check the logs"}]}""").Value!;
        var paste = new string('r', 20000);

        var answer = FormAnswerChecker.Check(steps, JsonNode.Parse($$"""{"step1":"{{paste}}","step2":""}""")!.AsObject(), null, "human", At);

        Assert.True(answer.Ok, answer.Problem?.Detail);
        Assert.Equal(["step1"], answer.Value.Values.Select(entry => entry.Key));
    }

    [Fact]
    public void The_resolution_keeps_the_numbered_heading_format_the_review_gate_reads()
    {
        var steps = AnswerForms.Read("""{"steps":[{"action":"Review \"the plan\" and decide"},{"action":"Check the facts"}]}""").Value!;
        var answer = FormAnswerChecker.Check(steps, JsonNode.Parse("""{"step1":"approve","step2":"{\"rows\":3}"}""")!.AsObject(), "Thanks", "human", At).Value!;

        var resolution = FormAnswerText.Resolution(steps, answer)!;

        Assert.Equal("### 1. Review \"the plan\" and decide\n\napprove\n\n### 2. Check the facts\n\n```json\n{\"rows\":3}\n```\n\n### Note\n\nThanks", resolution);
        Assert.Equal("approve", HandoffGates.FirstAnswerOf(resolution));
    }

    [Fact]
    public void The_answer_reads_as_label_to_value_lines_with_the_comment_and_a_long_value_continues_under_its_label()
    {
        var answer = Check("""{"decision":"changes","teams":["a","b"],"notify":true,"sure":true,"days":2.5,"why":"line one\nline two"}""", "See above").Value!;

        var lines = FormAnswerText.Lines(Form, answer);

        Assert.Equal(
        [
            "- Approve the plan? → changes",
            "- Environment → stage",
            "- Teams → a, b",
            "- Notify → yes",
            "- I checked → yes",
            "- Days → 2.5",
            "- Why → line one\n  line two",
            "- Comment → See above",
        ], lines);
    }

    private static PowerLoom.Contracts.Outcome<FormAnswer> Check(string answers, string? comment) =>
        FormAnswerChecker.Check(Form, JsonNode.Parse(answers)!.AsObject(), comment, "human", At);
}
