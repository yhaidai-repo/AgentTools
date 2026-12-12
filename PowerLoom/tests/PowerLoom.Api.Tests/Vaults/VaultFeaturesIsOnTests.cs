using PowerLoom.Persistence.Vaults;

namespace PowerLoom.Api.Tests.Vaults;

public sealed class VaultFeaturesIsOnTests
{
    [Theory]
    [InlineData("{\"adoSync\":true}", "adoSync", true)]
    [InlineData("{\"adoSync\":false}", "adoSync", false)]
    [InlineData("{\"mailSync\":true}", "adoSync", false)]
    [InlineData("{}", "adoSync", false)]
    [InlineData(null, "adoSync", false)]
    public void A_feature_is_on_only_when_the_stored_features_say_so(string? stored, string feature, bool expected)
    {
        Assert.Equal(expected, VaultFeatures.IsOn(stored, feature));
    }
}
