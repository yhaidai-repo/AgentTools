export type DropdownAlign = "left" | "right";

/** The side of its button a menu opens to, so it stays inside the viewport: the wanted side, unless the menu does not fit there and fits on the other. */
export function fittingAlign(wanted: DropdownAlign, button: { left: number; right: number }, menuWidth: number, viewportWidth: number): DropdownAlign {
  const other: DropdownAlign = wanted === "left" ? "right" : "left";
  const fits = (align: DropdownAlign) => (align === "right" ? button.right - menuWidth >= 0 : button.left + menuWidth <= viewportWidth);

  return fits(wanted) || !fits(other) ? wanted : other;
}

const MENU_EDGE_GAP = 12;
const MENU_LEAST_HEIGHT = 160;

/** How tall a menu may be so its bottom stays on screen: the room under its top edge, never less than a few rows (the menu then scrolls inside itself). */
export function fittingMaxHeight(menuTop: number, viewportHeight: number): number {
  return Math.max(MENU_LEAST_HEIGHT, Math.floor(viewportHeight - menuTop - MENU_EDGE_GAP));
}
