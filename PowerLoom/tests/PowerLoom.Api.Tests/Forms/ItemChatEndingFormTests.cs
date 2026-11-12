using PowerLoom.Features.Continue.Targets;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Items;

namespace PowerLoom.Api.Tests.Forms;

public sealed class ItemChatEndingFormTests
{
    private const string Form = """
        {"form":{"fields":[
          {"id":"decision","label":"Approve?","kind":"buttons","options":["approve","changes"]},
          {"id":"teams","label":"Teams","kind":"multiselect","options":["a","b"]},
          {"id":"notify","label":"Notify","kind":"switch"},
          {"id":"days","label":"Days","kind":"number"},
          {"id":"why","label":"Why","kind":"text"}
        ]}}
        """;

    [Fact]
    public void A_question_with_a_form_is_closed_with_an_entry_per_field_and_its_comment_and_a_plain_one_with_its_answer()
    {
        var withForm = new LocalItem { Id = "Q-7-001", PbiId = 7, Kind = ItemKinds.Question, Assignee = "human", Data = Form };
        var plain = new LocalItem { Id = "Q-7-002", PbiId = 7, Kind = ItemKinds.Question, Assignee = "human", Data = """{"why":"w"}""" };

        var formEnding = ItemChatEndings.Markdown(withForm);
        var plainEnding = ItemChatEndings.Markdown(plain);

        Assert.Contains("\"decision\":\"answer\",\"answers\":{\"decision\":\"<approve|changes>\",\"teams\":[\"<option>\"],\"notify\":true,\"days\":0,\"why\":\"<Why>\"},\"resolution\":\"<comment, or empty>\"}", formEnding);
        Assert.Contains("a buttons field is required", formEnding);
        Assert.Contains("\"decision\":\"answer\",\"resolution\":\"<the answer, markdown>\"}", plainEnding);
        Assert.DoesNotContain("\"answers\"", plainEnding);
    }
}
