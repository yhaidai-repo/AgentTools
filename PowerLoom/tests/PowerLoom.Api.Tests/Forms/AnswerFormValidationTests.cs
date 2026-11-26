using System.Text.Json.Nodes;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Forms.Models;

namespace PowerLoom.Api.Tests.Forms;

public sealed class AnswerFormValidationTests
{
    private const string Decision = """{"id":"decision","label":"Approve the plan?","kind":"buttons","options":["approve","changes"]}""";

    [Fact]
    public void A_form_of_every_kind_is_read_with_its_options_required_flag_and_default()
    {
        var form = ParseFields(
            Decision,
            """{"id":"env","label":"Environment","kind":"select","options":["dev","stage","prod"],"required":true,"default":"stage"}""",
            """{"id":"teams","label":"Teams","kind":"multiselect","options":["a","b","c"],"default":["a","c"]}""",
            """{"id":"notify","label":"Notify","kind":"switch","default":true}""",
            """{"id":"sure","label":"I checked","kind":"checkbox","required":true}""",
            """{"id":"why","label":"Why","kind":"text"}""",
            """{"id":"days","label":"Days","kind":"number","default":30}""");

        Assert.True(form.Ok, form.Problem?.Detail);
        Assert.Equal(["decision", "env", "teams", "notify", "sure", "why", "days"], form.Value.Fields.Select(field => field.Id));
        Assert.Equal(["dev", "stage", "prod"], form.Value.Fields[1].Options);
        Assert.True(form.Value.Fields[1].Required);
        Assert.Equal("stage", form.Value.Fields[1].Default!.GetValue<string>());
        Assert.False(form.Value.Fields[2].Required);
    }

    [Theory]
    [InlineData("""{"id":"x","label":"X","kind":"slider"}""", "kind `slider`")]
    [InlineData("""{"id":"1x","label":"X","kind":"text"}""", "needs an `id`")]
    [InlineData("""{"id":"x","label":"","kind":"text"}""", "needs a `label`")]
    [InlineData("""{"id":"x","label":"X","kind":"select","options":["only"]}""", "give 2 to 20 `options`")]
    [InlineData("""{"id":"x","label":"X","kind":"select"}""", "give 2 to 20 `options`")]
    [InlineData("""{"id":"x","label":"X","kind":"buttons","options":["a","b","c","d","e","f","g"]}""", "give 2 to 6 `options`")]
    [InlineData("""{"id":"x","label":"X","kind":"select","options":["a","a"]}""", "repeated")]
    [InlineData("""{"id":"x","label":"X","kind":"text","options":["a","b"]}""", "takes no `options`")]
    [InlineData("""{"id":"x","label":"X","kind":"select","options":["a","b"],"default":"c"}""", "`default` that does not fit")]
    [InlineData("""{"id":"x","label":"X","kind":"switch","default":"yes"}""", "`default` that does not fit")]
    [InlineData("""{"id":"x","label":"X","kind":"number","default":"ten"}""", "`default` that does not fit")]
    [InlineData("""{"id":"x","label":"X","kind":"buttons","options":["a","b"],"default":"a"}""", "no `default`")]
    [InlineData("""{"id":"x","label":"X","kind":"text","required":"yes"}""", "`required`")]
    public void A_field_that_breaks_a_rule_is_refused_naming_the_rule(string field, string expected)
    {
        var form = ParseFields(field);

        Assert.False(form.Ok);
        Assert.Contains("Form field 1", form.Problem!.Detail);
        Assert.Contains(expected, form.Problem.Detail);
    }

    [Fact]
    public void A_form_needs_fields_with_different_ids_and_at_most_one_buttons_field()
    {
        var twice = ParseFields("""{"id":"a","label":"A","kind":"text"}""", """{"id":"a","label":"B","kind":"text"}""");
        var twoButtons = ParseFields(Decision, """{"id":"other","label":"Other","kind":"buttons","options":["x","y"]}""");
        var none = AnswerForms.Parse(JsonNode.Parse("""{"fields":[]}"""));
        var notAForm = AnswerForms.Parse(JsonNode.Parse("""["a"]"""));
        var tooMany = ParseFields(Enumerable.Range(0, 21).Select(index => "{\"id\":\"f" + index + "\",\"label\":\"F\",\"kind\":\"text\"}").ToArray());

        Assert.Contains("different", twice.Problem!.Detail);
        Assert.Contains("at most one buttons field", twoButtons.Problem!.Detail);
        Assert.Contains("1 to 20 fields", none.Problem!.Detail);
        Assert.Contains("list of `fields`", notAForm.Problem!.Detail);
        Assert.Contains("1 to 20 fields", tooMany.Problem!.Detail);
    }

    [Fact]
    public void A_new_item_with_a_malformed_form_is_refused_and_one_without_a_form_is_not()
    {
        Assert.Null(AnswerForms.ProblemOfNewItem(null));
        Assert.Null(AnswerForms.ProblemOfNewItem("""{"why":"w"}"""));
        Assert.Null(AnswerForms.ProblemOfNewItem("""{"form":{"fields":[""" + Decision + "]}}"));
        Assert.Contains("kind `slider`", AnswerForms.ProblemOfNewItem("""{"form":{"fields":[{"id":"a","label":"A","kind":"slider"}]}}""")!.Detail);
    }

    [Fact]
    public void A_human_tasks_steps_become_text_fields_so_an_old_item_answers_the_same_way()
    {
        var data = """{"why":"w","solves":"s","steps":[{"action":"Run the query","source":"sql","resource":"db","query":null,"timeRange":null,"reportBack":"rows"},{"action":"","source":"other","resource":"r","query":null,"timeRange":null,"reportBack":"x"}]}""";

        var form = AnswerForms.Read(data);

        Assert.True(AnswerForms.Has(data));
        Assert.Equal([("step1", "Run the query", "text"), ("step2", "Step 2", "text")], form.Value!.Fields.Select(field => (field.Id, field.Label, field.Kind)));
        Assert.False(AnswerForms.Has("""{"why":"w"}"""));
        Assert.False(AnswerForms.Has(null));
    }

    [Fact]
    public void A_stored_form_wins_over_the_steps_next_to_it()
    {
        var data = """{"steps":[{"action":"Do it"}],"form":{"fields":[""" + Decision + "]}}";

        Assert.Equal(["decision"], AnswerForms.Read(data).Value!.Fields.Select(field => field.Id));
    }

    [Fact]
    public void Two_fields_may_not_share_a_label_and_two_steps_that_do_are_told_apart()
    {
        var same = ParseFields("""{"id":"a","label":"Env","kind":"text"}""", """{"id":"b","label":"env","kind":"text"}""");
        var steps = AnswerForms.Read("""{"steps":[{"action":"Run it"},{"action":"run it"},{"action":"Run it"}]}""").Value!;
        var long120 = new string('x', 130);
        var cut = AnswerForms.Read("{\"steps\":[{\"action\":\"" + long120 + "\"},{\"action\":\"" + long120 + "\"}]}").Value!;

        Assert.Contains("labels of a form's fields must be different", same.Problem!.Detail);
        Assert.Equal(["Run it", "run it (2)", "Run it (3)"], steps.Fields.Select(field => field.Label));
        Assert.Equal(2, cut.Fields.Select(field => field.Label).Distinct().Count());
        Assert.All(cut.Fields, field => Assert.True(field.Label.Length <= FormLimits.MaxLabel));
    }

    [Fact]
    public void An_option_may_be_as_long_as_a_questions_option_so_its_options_can_be_controls()
    {
        var longest = new string('x', FormLimits.MaxOption);
        var fits = ParseFields("{\"id\":\"answer\",\"label\":\"Your answer\",\"kind\":\"buttons\",\"options\":[\"" + longest + "\",\"b\"]}");
        var over = ParseFields("{\"id\":\"answer\",\"label\":\"Your answer\",\"kind\":\"buttons\",\"options\":[\"" + longest + "x\",\"b\"]}");

        Assert.Equal(100, FormLimits.MaxOption);
        Assert.True(fits.Ok, fits.Problem?.Detail);
        Assert.Contains("longer than 100 characters", over.Problem!.Detail);
    }

    [Fact]
    public void A_stored_form_that_is_not_valid_counts_as_none_so_the_item_stays_answerable_with_text()
    {
        Assert.False(AnswerForms.Has("""{"form":{"fields":[{"id":"x","label":"X","kind":"slider"}]}}"""));
        Assert.False(AnswerForms.Has("""{"form":"nonsense"}"""));
        Assert.True(AnswerForms.Has("""{"form":null,"steps":[{"action":"Do it"}]}"""));
    }

    private static PowerLoom.Contracts.Outcome<AnswerForm> ParseFields(params string[] fields) => AnswerForms.Parse(JsonNode.Parse("{\"fields\":[" + string.Join(",", fields) + "]}"));
}
