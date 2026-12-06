namespace PowerLoom.Common.Extensions;

public static class DoubleExtensions
{
    public static bool IsFiniteNonNegative(this double value) => double.IsFinite(value) && value >= 0;
}
