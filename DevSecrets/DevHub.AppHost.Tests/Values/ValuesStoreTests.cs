using DevHub.AppHost.Tests.Support;
using DevHub.AppHost.Values;

namespace DevHub.AppHost.Tests.Values;

public sealed class ValuesStoreTests
{
    [Theory]
    [InlineData("@values:db", null, "db")]
    [InlineData("@values:local:orders-url", "local", "orders-url")]
    public void Parse_SplitsAnOptionalEnvironmentFromTheName(string raw, string? environment, string name)
    {
        var reference = ValuesReference.Parse(raw);

        Assert.Equal(environment, reference.Environment);
        Assert.Equal(name, reference.Name);
        Assert.Equal(raw, ValuesReference.Of(name, environment));
    }

    [Fact]
    public void ReadText_ReadsTheRunsEnvironmentOrTheNamedOne()
    {
        using var folder = new TempFolder();
        folder.Write("values.dev.json", """{ "orders-url": "https://dev.example.com" }""");
        folder.Write("values.local.json", """{ "$extends": "dev", "orders-url": "https://localhost:7000" }""");

        var store = new ValuesStore(new ValuesFiles(folder.Path), "dev");

        Assert.Equal("https://dev.example.com", store.ReadText("@values:orders-url"));
        Assert.Equal("https://localhost:7000", store.ReadText("@values:local:orders-url"));
        Assert.Equal("plain text", store.ReadText("plain text"));
    }

    [Theory]
    [InlineData("""{ "key": "<fill-me>" }""")]
    [InlineData("""{ "key": "" }""")]
    [InlineData("""{ "other": "x" }""")]
    public void ReadText_RefusesAValueThatIsMissingEmptyOrAPlaceholder(string content)
    {
        using var folder = new TempFolder();
        folder.Write("values.dev.json", content);

        var store = new ValuesStore(new ValuesFiles(folder.Path), "dev");

        var exception = Assert.Throws<InvalidOperationException>(() => store.ReadText("@values:key"));

        Assert.Contains("'key'", exception.Message);
    }
}
