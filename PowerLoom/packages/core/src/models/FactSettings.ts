// The vault's facts setting (config key `vault:<name>:facts`, which PowerLoom writes and reads): the days a confirmed or
// re-checked fact needs no re-check. Null while the vault saved none: PowerLoom's default period applies.
export interface FactSettings {
  recheckDays: number | null;
}
