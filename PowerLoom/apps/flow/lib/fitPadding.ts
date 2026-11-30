const ROOM_UNDER_BAR_PX = 16;

/** The padding of a fitView call: `share` of the canvas on every side, and the top bar's height (plus a little room) on top, so what is fitted is never behind the floating bar. */
export function fitPadding(share: number, barBottomPx: number): { top: `${number}px`; right: `${number}%`; bottom: `${number}%`; left: `${number}%` } {
  const side = `${share * 100}%` as const;

  return { top: `${Math.round(barBottomPx + ROOM_UNDER_BAR_PX)}px` as const, right: side, bottom: side, left: side };
}

/** Where the top bar ends on screen (AppHeader publishes it as --bar-bottom); 0 before it has measured. */
export function barBottomPx(): number {
  return parseFloat(document.documentElement.style.getPropertyValue("--bar-bottom")) || 0;
}
