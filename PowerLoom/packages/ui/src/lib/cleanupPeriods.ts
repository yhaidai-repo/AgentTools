import type { CleanupPeriod } from "../models/CleanupPeriod";
import type { CleanupPeriodField } from "../models/CleanupPeriodField";
import type { CleanupPeriods } from "../models/CleanupPeriods";
import type { CleanupPreset } from "../models/CleanupPreset";
import type { NumberChoice } from "../models/NumberChoice";
import { CLEANUP_AREAS } from "./cleanupAreas";
import { withUnlisted } from "./numberChoices";

const NEVER_DELETE = 0;
const LONGEST_KEEP_DAYS = 365;
const CLEANUP_PERIODS = CLEANUP_AREAS.flatMap((area) => area.periods);

const KEEP_CHOICES: NumberChoice[] = [
  { value: 7, label: "1 week" },
  { value: 14, label: "2 weeks" },
  { value: 30, label: "1 month" },
  { value: 60, label: "2 months" },
  { value: 90, label: "3 months" },
  { value: 180, label: "6 months" },
  { value: LONGEST_KEEP_DAYS, label: "1 year" },
  { value: NEVER_DELETE, label: "Never delete" },
];

// "Balanced" is PowerLoom's defaults.
export const CLEANUP_PRESETS: CleanupPreset[] = [
  { id: "keep-more", label: "Keep more", periods: { closedPbiDays: 90, trashDays: 180, failedImportDays: 90, runEventDays: 180, failedRunEventDays: 365, browserArtefactDays: 30, failedRunBrowserArtefactDays: 90, sqlSnapshotDays: 90, sqlAutoBackupDays: 90, receivedReportDays: 180 } },
  { id: "balanced", label: "Balanced", periods: { closedPbiDays: 30, trashDays: 90, failedImportDays: 30, runEventDays: 90, failedRunEventDays: 180, browserArtefactDays: 14, failedRunBrowserArtefactDays: 60, sqlSnapshotDays: 30, sqlAutoBackupDays: 30, receivedReportDays: 90 } },
  { id: "keep-less", label: "Keep less", periods: { closedPbiDays: 14, trashDays: 30, failedImportDays: 14, runEventDays: 30, failedRunEventDays: 60, browserArtefactDays: 7, failedRunBrowserArtefactDays: 30, sqlSnapshotDays: 14, sqlAutoBackupDays: 14, receivedReportDays: 30 } },
];

// The options of a period's select: the listed ones and any other saved or chosen value, without those PowerLoom would
// refuse. The chosen one always stays, or the select would show, and post, another.
export function keepChoices(period: CleanupPeriod, periods: CleanupPeriods, savedDays: number): NumberChoice[] {
  const chosenDays = periods[period.field];
  const choices = withUnlisted(KEEP_CHOICES, [savedDays, chosenDays], daysLabelOf);

  return choices
    .filter((choice) => choice.value === chosenDays || fits(period, periods, choice.value))
    .sort((a, b) => keepLength(a.value) - keepLength(b.value));
}

// The options of a log keep period's select: the listed lengths and any other saved or chosen value. A log is always
// deleted in the end, so there is no "Never delete".
export function logKeepChoices(savedDays: number, chosenDays: number): NumberChoice[] {
  const lengths = KEEP_CHOICES.filter((choice) => choice.value !== NEVER_DELETE);

  return withUnlisted(lengths, [savedDays, chosenDays], daysLabelOf).sort((a, b) => a.value - b.value);
}

export function presetOf(periods: CleanupPeriods): CleanupPreset["id"] | "custom" {
  const match = CLEANUP_PRESETS.find((preset) => hasSamePeriods(periods, preset.periods));

  return match?.id ?? "custom";
}

// Changes one period, and with it any period that may no longer be that short.
export function withPeriod(periods: CleanupPeriods, field: CleanupPeriodField, days: number): CleanupPeriods {
  return CLEANUP_PERIODS.reduce(withFittingPeriod, { ...periods, [field]: days });
}

// A "Never delete" that no longer fits becomes the longest period, so the change shortens it no more than it must.
function withFittingPeriod(periods: CleanupPeriods, period: CleanupPeriod): CleanupPeriods {
  const days = periods[period.field];

  if (fits(period, periods, days)) {
    return periods;
  }

  const minimumDays = minimumDaysOf(period, periods);

  return { ...periods, [period.field]: days === NEVER_DELETE ? Math.max(LONGEST_KEEP_DAYS, minimumDays) : minimumDays };
}

function fits(period: CleanupPeriod, periods: CleanupPeriods, days: number): boolean {
  const minimumDays = minimumDaysOf(period, periods);

  if (days === NEVER_DELETE) {
    return period.canAlwaysBeNever === true || minimumDays === NEVER_DELETE;
  }

  return days >= minimumDays;
}

function minimumDaysOf(period: CleanupPeriod, periods: CleanupPeriods): number {
  return period.atLeast ? periods[period.atLeast] : NEVER_DELETE;
}

function hasSamePeriods(periods: CleanupPeriods, expected: CleanupPeriods): boolean {
  return CLEANUP_PERIODS.every(({ field }) => periods[field] === expected[field]);
}

function keepLength(days: number): number {
  return days === NEVER_DELETE ? Number.POSITIVE_INFINITY : days;
}

function daysLabelOf(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}
