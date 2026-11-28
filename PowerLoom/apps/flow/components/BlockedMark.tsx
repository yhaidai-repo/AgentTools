"use client";

import { useLocalText } from "@powerloom/ui";

// A blocked step's mark in its dots row: an amber "!", the reasons on hover and focus; the card's click opens its task, where
// they are in full.
export function BlockedMark({ reasons }: { reasons: string[] }) {
  const label = useLocalText(reasons.length === 0 ? "Blocked" : `Blocked: ${reasons.join("; ")}`);

  return <span className="exec-blocked" title={label} aria-label={label} role="img" tabIndex={0}>!</span>;
}
