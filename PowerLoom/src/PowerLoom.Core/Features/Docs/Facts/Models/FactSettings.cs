namespace PowerLoom.Features.Docs.Facts.Models;

// The vault's facts setting (config key `vault:<name>:facts`): the days a confirmed or re-checked fact needs no re-check.
public sealed class FactSettings
{
    public int RecheckDays { get; set; } = FactPeriod.DefaultDays;
}
