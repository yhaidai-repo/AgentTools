// An option as the person sees it on a control, with the recommended one marked (KI-027). Compared trimmed, as the form's options are.
export function optionText(option: string, recommended: string | null): string {
  return isRecommendedOption(option, recommended) ? `${option} (recommended)` : option;
}

export function isRecommendedOption(option: string, recommended: string | null): boolean {
  return option.trim() === recommended;
}
