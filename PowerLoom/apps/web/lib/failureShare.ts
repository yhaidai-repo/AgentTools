// A tool's failed calls as a share of its calls, in whole percent; a share that rounds to nothing still shows it failed.
export function failureShare(failed: number, calls: number): string {
  if (calls <= 0 || failed <= 0)
    return "0%";

  const percent = Math.round((failed / calls) * 100);

  return percent < 1 ? "<1%" : `${percent}%`;
}
