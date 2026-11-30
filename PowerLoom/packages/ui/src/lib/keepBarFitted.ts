import { barNeedsWrap } from "./barNeedsWrap";

const BELOW_BAR_GAP = 6;

/**
 * Sets data-fit on the bar ("wrapped" when its links don't fit on one row) and --bar-bottom on the page (where the bar ends,
 * for what floats under it). Measured in the layout effect and on every resize, before the browser paints, so the bar never
 * shows a clipped frame. Returns the cleanup.
 */
export function keepBarFitted(wrap: HTMLElement): () => void {
  const bar = wrap.querySelector<HTMLElement>(".bar");
  const nav = wrap.querySelector<HTMLElement>(".bar-nav");

  if (!bar || !nav) {
    return () => undefined;
  }

  const fit = () => fitBar(wrap, bar, nav);
  let width = -1;
  // Only a change of the wrap's width re-measures: fitting changes its height, which must not start another round.
  const widthChanges = new ResizeObserver(() => {
    if (wrap.clientWidth !== width) {
      width = wrap.clientWidth;
      fit();
    }
  });
  const contentChanges = new MutationObserver(fit);

  fit();
  widthChanges.observe(wrap);
  contentChanges.observe(nav, { childList: true, subtree: true, characterData: true });
  void document.fonts?.ready.then(fit);

  return () => {
    widthChanges.disconnect();
    contentChanges.disconnect();
  };
}

function fitBar(wrap: HTMLElement, bar: HTMLElement, nav: HTMLElement): void {
  const wasWrapped = bar.dataset.fit === "wrapped";

  bar.dataset.fit = "single";

  const wrapped = barNeedsWrap(wasWrapped, nav.scrollWidth - nav.clientWidth, roomInWrap(wrap) - bar.offsetWidth);

  bar.dataset.fit = wrapped ? "wrapped" : "single";
  document.documentElement.style.setProperty("--bar-bottom", `${Math.ceil(wrap.getBoundingClientRect().bottom) + BELOW_BAR_GAP}px`);
}

function roomInWrap(wrap: HTMLElement): number {
  const style = getComputedStyle(wrap);

  return wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}
