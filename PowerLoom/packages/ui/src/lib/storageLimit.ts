import type { NumberChoice } from "../models/NumberChoice";
import { formatBytes } from "./format";
import { withUnlisted } from "./numberChoices";

const BYTES_PER_MB = 1024 * 1024;

const STORAGE_LIMIT_CHOICES: NumberChoice[] = [
  { value: 0, label: "No limit" },
  { value: 1024, label: "1 GB" },
  { value: 2048, label: "2 GB" },
  { value: 5120, label: "5 GB" },
  { value: 10240, label: "10 GB" },
  { value: 20480, label: "20 GB" },
  { value: 51200, label: "50 GB" },
];

export function storageLimitChoices(keptMb: number[]): NumberChoice[] {
  return withUnlisted(STORAGE_LIMIT_CHOICES, keptMb, storageLimitLabelOf).sort((a, b) => a.value - b.value);
}

export function storageNowText(bytes: number, limitMb: number): string {
  const now = `Now ${formatBytes(bytes)}`;

  return limitMb > 0 ? `${now} of ${storageLimitLabelOf(limitMb)}` : now;
}

export function isOverStorageLimit(bytes: number, limitMb: number): boolean {
  return limitMb > 0 && bytes > limitMb * BYTES_PER_MB;
}

function storageLimitLabelOf(limitMb: number): string {
  return STORAGE_LIMIT_CHOICES.find((choice) => choice.value === limitMb)?.label ?? formatBytes(limitMb * BYTES_PER_MB);
}
