using DevHub.AppHost.Tests.Support;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Tests.Values;

public sealed class ValuesFilesTests
{
    [Fact]
    public void Read_LetsTheExtendingFileWinOverTheOneItExtends()
    {
        using var folder = new TempFolder();
        folder.Write("values.dev.json", """{ "a": "dev-a", "b": "dev-b" }""");
        folder.Write("values.local.json", """{ "$extends": "dev", "b": "local-b", "c": "local-c" }""");

        var values = new ValuesFiles(folder.Path).Read("local");

        Assert.Equal("dev-a", values["a"]);
        Assert.Equal("local-b", values["b"]);
        Assert.Equal("local-c", values["c"]);
        Assert.False(values.ContainsKey("$extends"));
    }

    [Fact]
    public void Read_RefusesAMissingFile()
    {
        using var folder = new TempFolder();

        Assert.Throws<FileNotFoundException>(() => new ValuesFiles(folder.Path).Read("dev"));
    }

    [Fact]
    public void Read_RefusesAChainThatIsTooDeep()
    {
        using var folder = new TempFolder();

        foreach (var number in Enumerable.Range(0, 7))
        {
            folder.Write($"values.v{number}.json", $$"""{ "$extends": "v{{number + 1}}" }""");
        }

        var exception = Assert.Throws<InvalidOperationException>(() => new ValuesFiles(folder.Path).Read("v0"));

        Assert.Contains("levels deep", exception.Message);
    }
}
