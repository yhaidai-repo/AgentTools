using DevHub.AppHost.Hosting;

namespace DevHub.AppHost.Tests.Hosting;

public sealed class RequiredEnvironmentTests
{
    [Fact]
    public void Assert_AcceptsAVariableWithTheExpectedValue()
    {
        const string variable = "DEVHUB_TEST_REQUIRED_OK";

        Environment.SetEnvironmentVariable(variable, "system");

        try
        {
            RequiredEnvironment.Assert("signals", new Dictionary<string, string> { [variable] = "system" });
        }
        finally
        {
            Environment.SetEnvironmentVariable(variable, null);
        }
    }

    [Fact]
    public void Assert_NamesEveryVariableThatIsMissingOrWrongAndHowToSetIt()
    {
        const string wrong = "DEVHUB_TEST_REQUIRED_WRONG";
        const string absent = "DEVHUB_TEST_REQUIRED_ABSENT";

        Environment.SetEnvironmentVariable(wrong, "other");

        try
        {
            var exception = Assert.Throws<InvalidOperationException>(
                () => RequiredEnvironment.Assert("signals", new Dictionary<string, string> { [wrong] = "system", [absent] = "on" }));

            Assert.Contains($"signals: environment variable {wrong} must be 'system' (setx {wrong} system)", exception.Message);
            Assert.Contains($"{absent} must be 'on'", exception.Message);
        }
        finally
        {
            Environment.SetEnvironmentVariable(wrong, null);
        }
    }
}
