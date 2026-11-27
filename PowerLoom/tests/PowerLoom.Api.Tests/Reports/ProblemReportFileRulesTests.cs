using PowerLoom.Infrastructure.Attachments;
using PowerLoom.Infrastructure.Attachments.Models;
using PowerLoom.MailIntegration.Features.Reports;

namespace PowerLoom.Api.Tests.Reports;

public sealed class ProblemReportFileRulesTests
{
    [Theory]
    [InlineData("shot.png", "image/png", "image/png")]
    [InlineData("shot.jpg", "IMAGE/JPEG", "image/jpeg")]
    [InlineData("run.log", "text/plain; charset=utf-8", "text/plain")]
    [InlineData("trace.json", "application/json", "application/json")]
    public void The_four_types_are_taken_without_their_parameters(string name, string contentType, string stored)
    {
        var files = ProblemReportFileRules.FilesOf([new UploadedFile(name, contentType, [1, 2, 3])]);

        var file = Assert.Single(files.Value!);

        Assert.Equal((name, stored), (file.Name, file.MediaType));
    }

    [Theory]
    [InlineData("tool.exe", "application/octet-stream")]
    [InlineData("page.html", "text/html")]
    [InlineData("shot.gif", "image/gif")]
    [InlineData("unnamed-type.txt", "")]
    [InlineData("odd.txt", "text")]
    public void Another_type_is_refused(string name, string contentType)
    {
        var files = ProblemReportFileRules.FilesOf([new UploadedFile(name, contentType, [1])]);

        Assert.StartsWith($"{name}: unsupported file type.", files.Problem?.Detail);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("two\nlines.txt")]
    public void A_file_without_a_one_line_name_is_refused(string name)
    {
        var files = ProblemReportFileRules.FilesOf([new UploadedFile(name, "text/plain", [1])]);

        Assert.StartsWith("A file needs a name", files.Problem?.Detail);
    }

    [Fact]
    public void A_file_may_not_take_the_report_s_own_name()
    {
        var files = ProblemReportFileRules.FilesOf([new UploadedFile("Report.JSON", "application/json", [1])]);

        Assert.Contains("the report's own file", files.Problem?.Detail);
    }

    [Fact]
    public void Five_files_are_taken_and_six_are_refused()
    {
        var five = ProblemReportFileRules.FilesOf(TextFiles(5));
        var six = ProblemReportFileRules.FilesOf(TextFiles(6));

        Assert.Equal(5, five.Value?.Count);
        Assert.Equal("At most 5 files; this report has 6.", six.Problem?.Detail);
    }

    [Fact]
    public void The_size_limit_counts_all_files_together()
    {
        var half = new byte[AttachmentLimits.MaxBytes / 2];

        var atLimit = ProblemReportFileRules.FilesOf([new UploadedFile("a.txt", "text/plain", half), new UploadedFile("b.txt", "text/plain", half)]);
        var past = ProblemReportFileRules.FilesOf([new UploadedFile("a.txt", "text/plain", half), new UploadedFile("b.txt", "text/plain", half), new UploadedFile("c.txt", "text/plain", [1])]);

        Assert.True(atLimit.Ok, atLimit.Problem?.Detail);
        Assert.Equal("The files are larger than 20 MB in all.", past.Problem?.Detail);
    }

    private static List<UploadedFile> TextFiles(int count) => Enumerable.Range(1, count).Select(number => new UploadedFile($"{number}.txt", "text/plain", [1])).ToList();
}
