using PowerLoom.Infrastructure.Backlog;

namespace PowerLoom.Api.Tests.Backlog;

public sealed class BacklogTreeTests
{
    [Fact]
    public void A_work_item_has_a_folder_of_its_id_and_slug_and_a_child_nests_inside_its_parents()
    {
        var top = BacklogTree.PbiFolder(null, 34881, "login-page");
        var child = BacklogTree.PbiFolder(top.Value, 34882, "form");
        var grandchild = BacklogTree.PbiFolder(child.Value, 34883, "button");

        Assert.Equal("pbi/PBI-34881-login-page", top.Value);
        Assert.Equal("pbi/PBI-34881-login-page/pbi/PBI-34882-form", child.Value);
        Assert.Equal("pbi/PBI-34881-login-page/pbi/PBI-34882-form/pbi/PBI-34883-button", grandchild.Value);
        Assert.Equal("pbi/PBI-34881-login-page/PBI-34881.md", BacklogTree.PbiNote(top.Value!, 34881));
    }

    [Fact]
    public void A_slug_is_made_of_the_title_and_read_back_from_the_folder_so_a_rename_changes_nothing()
    {
        var folder = BacklogTree.PbiFolder(null, 7, BacklogTree.Slug("Ünïcode: the *Login* page / v2!"));

        Assert.Equal("unicode-the-login-page-v2", BacklogTree.SlugOf(folder.Value!));
        Assert.Equal("", BacklogTree.Slug("???"));
        Assert.Equal("", BacklogTree.Slug("日本語のタイトル"));
        Assert.Equal("uber-cafe", BacklogTree.Slug("Über Café"));
        Assert.Null(BacklogTree.SlugOf("pbi/PBI-7"));
        Assert.Equal(40, BacklogTree.Slug(new string('a', 100)).Length);
    }

    [Fact]
    public void A_deep_tree_cuts_the_slug_to_keep_the_folder_short_and_refuses_one_that_cannot_fit()
    {
        var top = BacklogTree.PbiFolder(null, 100000, new string('x', 40));
        var cut = BacklogTree.PbiFolder(top.Value, 100001, new string('y', 100));
        string? deepest = null;
        var depth = 0;
        var next = BacklogTree.PbiFolder(null, 100000, "x");

        while (next.Ok)
        {
            deepest = next.Value;
            depth++;
            next = BacklogTree.PbiFolder(deepest, 100000 + depth, "x");
        }

        Assert.EndsWith($"/pbi/PBI-100001-{new string('y', 24)}", cut.Value);
        Assert.StartsWith("pbi/PBI-100000-xxxx", cut.Value);
        Assert.InRange(depth, 8, 12);
        Assert.True(deepest!.Length <= BacklogTree.FolderPathMax);
        Assert.Contains("nested too deep", next.Problem!.Detail);
    }

    [Fact]
    public void Long_titles_three_levels_deep_all_get_a_folder_with_a_shorter_slug_at_each_level()
    {
        var title = BacklogTree.Slug("Implement the patient eligibility verification retry for Medicaid payers");
        var first = BacklogTree.PbiFolder(null, 34881, title);
        var second = BacklogTree.PbiFolder(first.Value, 34882, title);
        var third = BacklogTree.PbiFolder(second.Value, 34883, title);
        var fourth = BacklogTree.PbiFolder(third.Value, 34884, title);

        Assert.Equal("pbi/PBI-34881-implement-the-patient-eligibility-verifi", first.Value);
        Assert.EndsWith("/pbi/PBI-34882-implement-the-patient-el", second.Value);
        Assert.EndsWith("/pbi/PBI-34883-implement-th", third.Value);
        Assert.EndsWith("/pbi/PBI-34884", fourth.Value);
        Assert.All(new[] { first, second, third, fourth }, folder => Assert.InRange(folder.Value!.Length, 1, BacklogTree.FolderPathMax));
    }

    [Fact]
    public void A_folder_a_work_item_has_is_kept_whatever_its_slug_when_it_is_directly_in_its_parents_and_made_new_when_it_is_not()
    {
        Assert.Equal("pbi/PBI-5-old-title", BacklogTree.PbiFolderFor(null, 5, "new-title", "pbi/PBI-5-old-title").Value);
        Assert.Equal("pbi/PBI-9-p/pbi/PBI-5", BacklogTree.PbiFolderFor("pbi/PBI-9-p", 5, "new-title", "pbi/PBI-9-p/pbi/PBI-5").Value);
        Assert.Equal("pbi/PBI-9-p/pbi/PBI-5-new-title", BacklogTree.PbiFolderFor("pbi/PBI-9-p", 5, "new-title", "pbi/PBI-5-old-title").Value);
        Assert.Equal("pbi/PBI-5-new-title", BacklogTree.PbiFolderFor(null, 5, "new-title", "pbi/PBI-55-other").Value);
    }

    [Fact]
    public void An_upload_name_is_cut_to_what_a_deep_folder_leaves_so_the_file_still_gets_a_valid_path()
    {
        var deep = BacklogTree.PbiFolder(BacklogTree.PbiFolder(BacklogTree.PbiFolder(null, 100000, "x").Value, 100001, "x").Value, 100002, "x").Value!;
        var task = BacklogTree.TaskFolder(BacklogTree.TaskNote(BacklogTree.ExecutionContainer(deep, "FL-123", "FX-1234"), "RT-100002-001"));
        var path = BacklogTree.AttachmentFile(task, 123456, new string('n', 200) + ".xlsx");

        Assert.True(BacklogTree.Check(path).Ok, path);
        Assert.EndsWith(".xlsx", path);
    }

    [Fact]
    public void A_task_is_a_note_with_a_folder_of_its_runs_and_files_beside_it()
    {
        const string folder = "pbi/PBI-9-x";
        var management = BacklogTree.TaskNote(BacklogTree.ManagementContainer(folder), "RT-9-001");
        var inFlow = BacklogTree.TaskNote(BacklogTree.ExecutionContainer(folder, "FL-3", "FX-12"), "RT-9-002");
        var withoutPbi = BacklogTree.TaskNote(BacklogTree.TaskRoot, "WT-004");

        Assert.Equal("pbi/PBI-9-x/management/RT-9-001.md", management);
        Assert.Equal("pbi/PBI-9-x/flows/FL-3/FX-12/RT-9-002.md", inFlow);
        Assert.Equal("tasks/WT-004.md", withoutPbi);
        Assert.Equal("pbi/PBI-9-x/management/RT-9-001", BacklogTree.TaskFolder(management));
        Assert.Equal("pbi/PBI-9-x/management/RT-9-001/RUN-2085/result.md", BacklogTree.ResultNote(BacklogTree.TaskFolder(management), 2085, 7));
        Assert.Equal("pbi/PBI-9-x/management/RT-9-001/RUN-2085/assets", BacklogTree.ResultAssets(BacklogTree.TaskFolder(management), 2085, 7));
        Assert.Equal("pbi/PBI-9-x/management/RT-9-001/RESULT-7/result.md", BacklogTree.ResultNote(BacklogTree.TaskFolder(management), null, 7));
        Assert.Equal("pbi/PBI-9-x/management/RUN-2085/result.md", BacklogTree.OrphanResultNote(folder, 2085, 7));
    }

    [Fact]
    public void Items_that_are_not_tasks_keep_their_kinds_folder_and_uploads_go_in_an_attachments_folder()
    {
        Assert.Equal("pbi/PBI-9-x/questions/Q-9-001.md", BacklogTree.ItemNote("pbi/PBI-9-x", "Q-9-001", "question"));
        Assert.Equal("pbi/PBI-9-x/research/RR-9-001.md", BacklogTree.ItemNote("pbi/PBI-9-x", "RR-9-001", "research-result"));
        Assert.Equal("pbi/PBI-9-x/items/HT-9-001.md", BacklogTree.ItemNote("pbi/PBI-9-x", "HT-9-001", "human"));
        Assert.Equal("pbi/PBI-9-x/attachments/ATT-14-ids.csv", BacklogTree.AttachmentFile("pbi/PBI-9-x", 14, "ids.csv"));
        Assert.Equal("pbi/PBI-9-x/management/RT-9-001/attachments/ATT-14-ids.csv", BacklogTree.AttachmentFile("pbi/PBI-9-x/management/RT-9-001", 14, "ids.csv"));
    }

    [Theory]
    [InlineData("report.pdf", "report.pdf")]
    [InlineData("a b/c\\d:e*f?g\"h<i>j|k.txt", "a-b-c-d-e-f-g-h-i-j-k.txt")]
    [InlineData("../../etc/passwd", "etc-passwd")]
    [InlineData("name. ", "name")]
    [InlineData("...", "file")]
    [InlineData("CON", "CON")]
    public void An_upload_keeps_a_name_made_of_plain_characters(string name, string expected)
    {
        Assert.Equal(expected, BacklogTree.SafeName(name));
    }

    [Fact]
    public void A_long_upload_name_is_cut_but_keeps_its_extension()
    {
        var name = BacklogTree.SafeName(new string('n', 300) + ".xlsx");

        Assert.Equal(BacklogTree.SegmentMax, name.Length);
        Assert.EndsWith(".xlsx", name);
        Assert.True(BacklogTree.Check(BacklogTree.AttachmentFile("pbi/PBI-9-x", 99999, new string('n', 300) + ".xlsx")).Ok);
    }

    [Theory]
    [InlineData("pbi/PBI-9-x/PBI-9.md")]
    [InlineData("pbi/PBI-9-x/flows/FL-3/FX-12/RT-9-002/RUN-5/assets/ATT-1-a.png")]
    [InlineData("tasks/WT-004.md")]
    [InlineData("chats/pbi-9.md")]
    [InlineData("_templates/pbi.md")]
    public void A_path_in_the_tree_is_accepted(string path)
    {
        Assert.True(BacklogTree.Check(path).Ok);
    }

    [Theory]
    [InlineData("", "not a relative path")]
    [InlineData("/etc/passwd", "not a relative path")]
    [InlineData("pbi\\PBI-9-x\\PBI-9.md", "not a relative path")]
    [InlineData("pbi/../../x.md", "not a folder or file name")]
    [InlineData("pbi/./x.md", "not a folder or file name")]
    [InlineData("pbi//x.md", "not a folder or file name")]
    [InlineData("pbi/a:b/x.md", "character Windows does not allow")]
    [InlineData("pbi/x?.md", "character Windows does not allow")]
    [InlineData("pbi/trailing./x.md", "character Windows does not allow")]
    [InlineData("pbi/trailing /x.md", "character Windows does not allow")]
    [InlineData("pbi/con/x.md", "reserved device name")]
    [InlineData("pbi/AUX.txt", "reserved device name")]
    public void A_path_that_escapes_the_tree_or_cannot_be_created_on_windows_is_refused_with_its_reason(string path, string reason)
    {
        var result = BacklogTree.Check(path);

        Assert.False(result.Ok);
        Assert.Contains(reason, result.Problem!.Detail);
    }

    [Fact]
    public void A_path_longer_than_a_path_may_be_is_refused()
    {
        var path = string.Join("/", Enumerable.Range(0, 5).Select(_ => new string('a', 50)));

        Assert.False(BacklogTree.Check(path).Ok);
        Assert.False(BacklogTree.Check($"pbi/{new string('a', 101)}/x.md").Ok);
    }
}
