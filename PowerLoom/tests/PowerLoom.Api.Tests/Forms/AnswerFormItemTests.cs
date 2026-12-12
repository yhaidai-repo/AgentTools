using System.Text.Json;
using Alba;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PowerLoom.Api.Tests.Backlog;
using PowerLoom.Domain.Tasks;
using PowerLoom.Domain.Tasks.Forms;
using PowerLoom.Domain.Tasks.Models;
using PowerLoom.Features.Pbis.Notes;
using PowerLoom.Features.Tasks.CloseItem;
using PowerLoom.Features.Tasks.CloseItem.Models;
using PowerLoom.Persistence;
using PowerLoom.Persistence.Entities;
using PowerLoom.Persistence.Enums;
using PowerLoom.Persistence.Items;
using Wolverine;
using Wolverine.Tracking;

namespace PowerLoom.Api.Tests.Forms;

// An item with an answer form is answered through its fields: validated against the form when it is closed, stored as
// {fieldId: value} with who and when, and written to the item's resolution and note.
[Collection(PowerLoomCollection.Name)]
public sealed class AnswerFormItemTests(PowerLoomHost host)
{
    private const string Form = """
        {"form":{"fields":[
          {"id":"decision","label":"Approve the plan?","kind":"buttons","options":["approve","changes"]},
          {"id":"env","label":"Environment","kind":"select","options":["dev","stage","prod"],"default":"stage"},
          {"id":"notify","label":"Notify the team","kind":"switch"}
        ]}}
        """;

    private const string RequiredForm = """
        {"form":{"fields":[
          {"id":"decision","label":"Approve the plan?","kind":"buttons","options":["approve","changes"]},
          {"id":"env","label":"Environment","kind":"select","options":["dev","prod"],"required":true},
          {"id":"why","label":"Why","kind":"text","required":true}
        ]}}
        """;

    [Fact]
    public async Task A_click_on_the_buttons_field_answers_a_question_and_the_answer_is_stored_with_who_and_when()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, Form);

        var closed = await PostCloseAsync(Close(seed, CloseDecision.Answer, """{"decision":"approve"}"""), question);
        var item = await LoadAsync(question);
        var answer = ItemAnswers.Read(item.Data)!;

        Assert.Equal("answered", closed.Status);
        Assert.Equal(ItemStatus.Answered, item.Status);
        Assert.Equal(["decision", "env"], answer.Values.Select(entry => entry.Key).Order());
        Assert.Equal("approve", answer.Values["decision"]!.GetValue<string>());
        Assert.Equal("stage", answer.Values["env"]!.GetValue<string>());
        Assert.Equal("human", answer.By);
        Assert.True(answer.At > DateTime.UtcNow.AddMinutes(-5));
        Assert.Equal("### 1. Approve the plan?\n\napprove\n\n### 2. Environment\n\nstage", item.Resolution);
        Assert.True(AnswerForms.Has(item.Data));
    }

    [Fact]
    public async Task A_choice_only_the_user_makes_keeps_a_field_they_leave_out_unanswered_whatever_default_it_stored()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, Form.Replace("{\"form\"", "{\"userDecides\":true,\"form\""));

        await PostCloseAsync(Close(seed, CloseDecision.Answer, """{"decision":"approve"}"""), question);
        var answer = ItemAnswers.Read((await LoadAsync(question)).Data)!;

        Assert.Equal(["decision"], answer.Values.Select(entry => entry.Key));
    }

    [Fact]
    public async Task Other_with_a_comment_answers_a_form_whose_fields_are_all_required_and_says_so_in_the_stored_lines()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, RequiredForm);

        var closed = await PostCloseAsync(Close(seed, CloseDecision.Answer, """{"decision":"Other"}""") with { Resolution = "Neither: split it first." }, question);
        var item = await LoadAsync(question);
        var answer = ItemAnswers.Read(item.Data)!;
        var lines = FormAnswerText.Lines(AnswerForms.Read(item.Data).Value!, answer);

        Assert.Equal("answered", closed.Status);
        Assert.Equal("Other", answer.Values["decision"]!.GetValue<string>());
        Assert.Contains("- Approve the plan? → Other (own answer, in the comment)", lines);
        Assert.Contains("- Comment → Neither: split it first.", lines);
        Assert.Contains("### 1. Approve the plan?\n\nOther (own answer, in the comment)", item.Resolution);
        Assert.EndsWith("### Note\n\nNeither: split it first.", item.Resolution);
    }

    [Fact]
    public async Task Other_without_a_comment_is_refused_and_a_required_field_still_counts_without_Other()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, RequiredForm);

        var noComment = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"Other"}"""), question);
        var blankComment = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"Other"}""") with { Resolution = "   " }, question);
        var plainOption = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"approve"}"""), question);

        Assert.Contains("Write your answer in the comment to use Other", noComment);
        Assert.Contains("Write your answer in the comment to use Other", blankComment);
        Assert.Contains("\"Environment\" is required", plainOption);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    [Fact]
    public async Task A_form_with_a_buttons_field_needs_a_click_and_a_wrong_option_leaves_the_item_open()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, Form);

        var noClick = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"env":"dev"}"""), question);
        var wrong = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"maybe"}"""), question);
        var unknown = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"approve","size":3}"""), question);
        var empty = await RefusedAsync(Close(seed, CloseDecision.Answer, null), question);
        var item = await LoadAsync(question);

        Assert.Contains("\"Approve the plan?\" is required", noClick);
        Assert.Contains("no option \"maybe\"", wrong);
        Assert.Contains("\"size\" is not a field of this form", unknown);
        Assert.Contains("Answer a field, write a comment or attach a file", empty);
        Assert.Equal((ItemStatus.Open, null), (item.Status, item.Resolution));
        Assert.Null(ItemAnswers.Read(item.Data));
    }

    [Fact]
    public async Task The_dry_run_checks_the_answers_too_and_closes_nothing()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, Form);

        var refused = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"maybe"}""") with { DryRun = true }, question);
        var allowed = await PostCloseAsync(Close(seed, CloseDecision.Answer, """{"decision":"changes"}""") with { DryRun = true }, question);

        Assert.Contains("no option \"maybe\"", refused);
        Assert.Equal(CloseItemEndpoint.Closable, allowed.Status);
        Assert.Equal(ItemStatus.Open, (await LoadAsync(question)).Status);
    }

    [Fact]
    public async Task The_comment_every_form_keeps_is_stored_with_the_answers_and_read_with_them()
    {
        var seed = new BacklogSeed(host);
        var task = await SeedAsync(seed, ItemKinds.Human, Form);

        var closed = await PostCloseAsync(Close(seed, CloseDecision.Done, """{"decision":"changes","notify":true}""") with { Resolution = "  Archive after 30 days, not 7.  " }, task);
        var item = await LoadAsync(task);
        var answer = ItemAnswers.Read(item.Data)!;

        Assert.Equal("done", closed.Status);
        Assert.Equal("Archive after 30 days, not 7.", answer.Comment);
        Assert.True(answer.Values["notify"]!.GetValue<bool>());
        Assert.EndsWith("### Note\n\nArchive after 30 days, not 7.", item.Resolution);
        Assert.Equal("changes", HandoffGates.FirstAnswerOf(item.Resolution));
    }

    [Fact]
    public async Task A_human_task_from_before_forms_is_answered_per_step_as_text_fields()
    {
        var seed = new BacklogSeed(host);
        var steps = """{"why":"w","solves":"s","steps":[{"action":"Review the plan and decide","source":"other","resource":"r","query":null,"timeRange":null,"reportBack":"approve or changes"},{"action":"Check the facts","source":"other","resource":"r","query":null,"timeRange":null,"reportBack":"ok"}]}""";
        var task = await SeedAsync(seed, ItemKinds.Human, steps);

        var closed = await PostCloseAsync(Close(seed, CloseDecision.Done, """{"step1":"approve"}"""), task);
        var item = await LoadAsync(task);

        Assert.Equal("done", closed.Status);
        Assert.Equal("### 1. Review the plan and decide\n\napprove", item.Resolution);
        Assert.Equal("approve", HandoffGates.FirstAnswerOf(item.Resolution));
        Assert.Equal(["step1"], ItemAnswers.Read(item.Data)!.Values.Select(entry => entry.Key));
    }

    [Fact]
    public async Task Answers_are_refused_for_an_item_without_a_form()
    {
        var seed = new BacklogSeed(host);
        var plain = await SeedAsync(seed, ItemKinds.Question, """{"why":"w","options":["a","b"]}""");

        var noForm = await RefusedAsync(Close(seed, CloseDecision.Answer, """{"decision":"a"}"""), plain);
        var textAnswer = await PostCloseAsync(Close(seed, CloseDecision.Answer, null) with { Resolution = "a" }, plain);

        Assert.Contains("has no form to answer", noForm);
        Assert.Equal("answered", textAnswer.Status);
    }

    [Fact]
    public async Task An_item_whose_stored_form_is_invalid_is_answered_with_text_like_one_without_a_form()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, """{"form":{"fields":[{"id":"x","label":"X","kind":"slider"}]}}""");

        var closed = await PostCloseAsync(Close(seed, CloseDecision.Answer, null) with { Resolution = "Confirm" }, question);

        Assert.Equal("answered", closed.Status);
        Assert.Equal("Confirm", (await LoadAsync(question)).Resolution);
    }

    [Fact]
    public async Task A_dismissal_or_a_cancellation_ignores_the_answers_a_form_always_sends_and_stores_none()
    {
        var seed = new BacklogSeed(host);
        var steps = """{"why":"w","solves":"s","steps":[{"action":"Run it","source":"other","resource":"r","query":null,"timeRange":null,"reportBack":"x"}]}""";
        var ids = await SeedAllAsync(seed, (ItemKinds.Question, Form), (ItemKinds.Human, steps), (ItemKinds.Human, Form));
        var (question, oldTask, formTask) = (ids[0], ids[1], ids[2]);

        var dismissed = await PostCloseAsync(Close(seed, CloseDecision.Dismiss, """{"notify":false,"env":"stage"}""") with { Resolution = "not needed" }, question);
        var cancelled = await PostCloseAsync(Close(seed, CloseDecision.Cancel, """{"step1":"half a paste"}"""), oldTask);
        var formCancelled = await PostCloseAsync(Close(seed, CloseDecision.Cancel, """{"decision":"nonsense"}"""), formTask);

        Assert.Equal(("dismissed", "cancelled", "cancelled"), (dismissed.Status, cancelled.Status, formCancelled.Status));
        Assert.Equal("not needed", (await LoadAsync(question)).Resolution);

        foreach (var id in ids)
            Assert.Null(ItemAnswers.Read((await LoadAsync(id)).Data));
    }

    [Fact]
    public async Task The_note_lists_the_form_while_the_item_is_open_and_label_to_value_once_it_is_answered()
    {
        var seed = new BacklogSeed(host);
        var question = await SeedAsync(seed, ItemKinds.Question, Form);

        await RenderAsync(seed);

        var open = seed.ReadText(await NotePathAsync(question));

        Assert.Contains("_Answer in PowerLoom._", open);
        Assert.Contains("- Approve the plan? (buttons: approve / changes), required", open);
        Assert.Contains("- Environment (select: dev / stage / prod)", open);

        File.AppendAllText(Path.Combine(seed.Root, await NotePathAsync(question)), "\nmy own remark\n");
        await PostCloseAsync(Close(seed, CloseDecision.Answer, """{"decision":"changes","notify":true}""") with { Resolution = "See the thread.\n## Notes\nnot mine" }, question);
        await RenderAsync(seed);

        var answered = seed.ReadText(await NotePathAsync(question));

        Assert.Contains("answered · human · ", answered);
        Assert.Contains("- Approve the plan? → changes", answered);
        Assert.Contains("- Environment → stage", answered);
        Assert.Contains("- Notify the team → yes", answered);
        Assert.Contains("- Comment → See the thread.", answered);
        Assert.DoesNotContain("_Answer in PowerLoom._", answered);
        Assert.Contains("my own remark", answered);
        Assert.Equal(1, answered.Split("<!-- powerloom:user-notes -->").Length - 1);
        Assert.Equal("## Notes\n\nmy own remark\n", answered[answered.IndexOf("## Notes\n\nmy own", StringComparison.Ordinal)..]);
    }

    private static CloseRequest Close(BacklogSeed seed, CloseDecision decision, string? answers) =>
        new(seed.Parent, decision, null, false, false, answers is null ? null : JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(answers));

    // The close publishes the PBI change, which renders its notes in the background: wait for that, so a render the test asks for
    // next never races it on the same file.
    private async Task<ClosedItem> PostCloseAsync(CloseRequest request, string itemId)
    {
        ClosedItem? closed = null;

        await host.Host.Services.TrackActivity().Timeout(TimeSpan.FromSeconds(30)).ExecuteAndWaitAsync((Func<IMessageContext, Task>)(async _ => closed = await host.Host.PostJson(request, $"/api/items/{itemId}/close").Receive<ClosedItem>()));

        return closed!;
    }

    private async Task<string> RefusedAsync(CloseRequest request, string itemId)
    {
        var result = await host.Host.Scenario(scenario =>
        {
            scenario.Post.Json(request).ToUrl($"/api/items/{itemId}/close");
            scenario.StatusCodeShouldBe(400);
        });

        using var problem = JsonDocument.Parse(await result.ReadAsTextAsync());

        return problem.RootElement.GetProperty("detail").GetString()!;
    }

    private async Task<string> SeedAsync(BacklogSeed seed, string kind, string data) => (await SeedAllAsync(seed, (kind, data)))[0];

    // The PBI and its vault are made once; the items are open items for the person.
    private async Task<List<string>> SeedAllAsync(BacklogSeed seed, params (string Kind, string Data)[] items)
    {
        using var scope = await seed.OpenAsync();
        var db = scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>();
        var ids = items.Select(item => $"{(item.Kind == ItemKinds.Human ? "HT" : "Q")}-{seed.Parent}-{Guid.NewGuid():N}"[..20]).ToList();

        db.WorkItems.Add(seed.Pbi(seed.Parent, "Plan review"));
        await db.SaveChangesAsync();

        foreach (var (id, item) in ids.Zip(items))
        {
            var row = seed.Item(id, seed.Parent, item.Kind, data: item.Data);

            row.Assignee = "human";
            row.Body = "Is the plan right?";
            db.LocalItems.Add(row);
        }

        await db.SaveChangesAsync();

        return ids;
    }

    private async Task<LocalItem> LoadAsync(string id)
    {
        using var scope = host.Host.Services.CreateScope();

        return await scope.ServiceProvider.GetRequiredService<PowerLoomDbContext>().LocalItems.AsNoTracking().SingleAsync(item => item.Id == id);
    }

    private async Task<string> NotePathAsync(string id) => (await LoadAsync(id)).VaultPath!;

    private async Task RenderAsync(BacklogSeed seed)
    {
        using var scope = host.Host.Services.CreateScope();

        await scope.ServiceProvider.GetRequiredService<PbiNotesRenderer>().RenderAsync(seed.Parent, CancellationToken.None);
    }
}
