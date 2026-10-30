// browser_evaluate sources the renderer runs. Captions and highlights are drawn by the page itself (fixed styles, so
// every render looks the same) and removed again before the step's action.
const OVERLAY = "data-powerloom-demo";
const FONT = "600 20px/1.35 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** Run on the target: scrolls it to the middle of the viewport and returns its box and whether it is a password field. */
export const TARGET_SCRIPT = `(element) => {
  element.scrollIntoView({ block: "center", inline: "center" });
  const r = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return { x: r.x, y: r.y, width: r.width, height: r.height, visible: r.width > 0 && r.height > 0 && style.visibility !== "hidden", secret: element.type === "password" };
}`;

export function captionScript(text: string): string {
  return `() => {
    const band = document.createElement("div");
    band.setAttribute("${OVERLAY}", "caption");
    band.textContent = ${JSON.stringify(text)};
    band.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;padding:10px 18px;border-radius:10px;background:rgba(17,24,39,.88);color:#fff;font:${FONT};text-align:center;z-index:2147483647;pointer-events:none;box-shadow:0 6px 24px rgba(0,0,0,.25)";
    document.body.appendChild(band);
    return { shown: true };
  }`;
}

/** Run on the target: a blue outline around it. */
export const HIGHLIGHT_SCRIPT = `(element) => {
  const r = element.getBoundingClientRect();
  const ring = document.createElement("div");
  ring.setAttribute("${OVERLAY}", "highlight");
  ring.style.cssText = "position:fixed;left:" + (r.x - 6) + "px;top:" + (r.y - 6) + "px;width:" + (r.width + 12) + "px;height:" + (r.height + 12) + "px;border:3px solid #3b82f6;border-radius:8px;box-shadow:0 0 0 4px rgba(59,130,246,.25);z-index:2147483646;pointer-events:none;box-sizing:border-box";
  document.body.appendChild(ring);
  return { shown: true };
}`;

export const CLEAR_OVERLAYS_SCRIPT = `() => {
  document.querySelectorAll("[${OVERLAY}]").forEach((node) => node.remove());
  return { cleared: true };
}`;

/** Sets the task's start cookies on the current origin; names and values are validated plain tokens. */
export function cookiesScript(cookies: { name: string; value: string }[]): string {
  const lines = cookies.map((cookie) => `document.cookie = ${JSON.stringify(`${cookie.name}=${cookie.value}; path=/; SameSite=Lax`)};`);

  return `() => { ${lines.join(" ")} return { set: ${cookies.length} }; }`;
}

/** The final page: its path, and which of the expected texts are not visible in the viewport (text or field value). */
export function endStateScript(texts: string[]): string {
  return `() => {
    const inView = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    const shown = (element) => element && getComputedStyle(element).visibility !== "hidden" && getComputedStyle(element).opacity !== "0";
    const norm = (value) => value.replace(/\\s+/g, " ").trim().toLowerCase();
    const visible = (text) => {
      const wanted = norm(text);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!norm(node.textContent || "").includes(wanted) || node.parentElement?.closest("[${OVERLAY}]")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (inView(range.getBoundingClientRect()) && shown(node.parentElement)) return true;
      }
      return Array.from(document.querySelectorAll("input, textarea")).some((field) => norm(field.value || "").includes(wanted) && inView(field.getBoundingClientRect()) && shown(field));
    };
    return { path: location.pathname, missing: ${JSON.stringify(texts)}.filter((text) => !visible(text)) };
  }`;
}
