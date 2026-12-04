// How a retired case was taken out of use: its status line's `· replaced by CASE-n (date)` or `· retired (date)` and the `- Retired:` reason.
// A case a person marked `[RESOLVED]` by hand may have neither (`date` null, `reason` empty).
export interface TestCaseRetirement {
  date: string | null;
  reason: string;
  replacedBy: string | null;
}
