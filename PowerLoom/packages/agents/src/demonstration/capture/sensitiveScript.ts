import type { SensitiveType } from "@powerloom/core";
import type { VaultRules } from "./models/VaultRules";
import { detectionWithNames, NO_VAULT_RULES } from "./sensitiveRules";

// What a section keeps readable so it stays recognizable: headings, labels and the tab buttons.
const SECTION_LABELS = "h1,h2,h3,h4,h5,h6,label,th,dt,legend,button,a[role=tab],[class*=\"title\"],[class*=\"label\"],[class*=\"header\"]";
// Only a real header cell or row: a layout class such as PVS's <body class="page-header-fixed"> sits above every value.
// A heading names a section, not a value: "Patient" above the patient rows must not hide the row with its labels.
const HEADER_CELLS = "th,thead,[role=\"columnheader\"],[class*=\"header-cell\"],[class*=\"header-row\"]";

/** browser_evaluate source: the boxes of what `types` hide, in CSS pixels of the viewport, as tight as the text allows: the
 *  matched characters, a field's own box, the text beside a label. An iframe can't be read, so its whole box counts. Text
 *  an opaque layer fully covers (the page behind a dialog) can't be seen, so it gets no box; a dimmed backdrop lets text
 *  show through, so what lies under one still does. Any failure comes back as `error`, so a caller can refuse the capture
 *  instead of taking it unchecked. */
export function sensitiveBoxesScript(types: readonly SensitiveType[], names: readonly string[] = [], vaultRules: VaultRules = NO_VAULT_RULES): string {
  return `() => {
    const { patterns, labels, valueSelectors, sectionSelectors, wholeSelectors } = ${JSON.stringify(detectionWithNames(types, names, vaultRules))};
    const boxes = [];
    const regexes = () => patterns.map((pattern) => new RegExp(pattern.source, pattern.flags));
    const escapeRegex = (text) => text.replace(/[.*+?^\${}()|[\\]\\\\-]/g, "\\\\$&");
    const names = labels.map((label) => escapeRegex(label).replace(/\\s+/g, "\\\\s+")).join("|");
    const wholeLabel = new RegExp("^\\\\s*(?:" + names + ")\\\\s*[*#]?\\\\s*:?\\\\s*$", "i");
    const inlineLabel = new RegExp("^\\\\s*(?:" + names + ")\\\\s*:\\\\s*(\\\\S.*)$", "i");
    const skippedFields = new Set(["hidden", "checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "password"]);
    const skippedParents = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
    const seenThrough = (element) => element !== null && (Number(getComputedStyle(element).opacity) < 1 || seenThrough(element.parentElement));
    const isSolidLayer = (element) => Number(getComputedStyle(element).backgroundColor.match(/[\\d.]+/g)?.[3] ?? 1) === 1 && !seenThrough(element);
    const coveredAt = (owner, [x, y]) => {
      const stack = document.elementsFromPoint(x, y);
      const depth = stack.findIndex((layer) => layer === owner || layer.contains(owner) || owner.contains(layer));
      return stack.slice(0, Math.max(depth, 0)).some(isSolidLayer);
    };
    const samplePoints = ({ x, y, width, height }) => {
      const [left, top, right, bottom] = [x + 1, y + 1, x + width - 1, y + height - 1];
      return [[x + width / 2, y + height / 2], [left, top], [right, top], [left, bottom], [right, bottom]];
    };
    const isCovered = (rect, owner) => samplePoints(rect).every((point) => coveredAt(owner, point));
    const keep = (rect, owner) => { if (rect.width > 0 && rect.height > 0 && !isCovered(rect, owner)) boxes.push([rect.x, rect.y, rect.width, rect.height]); };
    const shown = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const isField = (element) => ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
    const fieldText = (field) => field.tagName === "SELECT" ? (field.selectedOptions[0]?.textContent ?? "") : field.value;
    const markRange = (range, owner) => Array.from(range.getClientRects()).forEach((rect) => keep(rect, owner));
    const markText = (node, start, end) => {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      markRange(range, node.parentElement);
    };
    const markContents = (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      markRange(range, element);
    };
    const markValueOf = (element) => {
      if (!element || !shown(element)) return;
      if (!isField(element)) return markContents(element);
      if (fieldText(element).trim()) keep(element.getBoundingClientRect(), element);
    };
    const inHeaderRow = (element) => element.closest(${JSON.stringify(HEADER_CELLS)}) !== null;
    const siblingValue = (element) => {
      const sibling = element.nextElementSibling;
      return sibling && !wholeLabel.test(sibling.textContent) ? sibling : null;
    };
    const valueBeside = (element) => element.closest("label")?.control ?? (inHeaderRow(element) ? null : siblingValue(element));
    const markLabelled = (node, parent) => {
      if (!names || parent.matches("h1,h2,h3,h4,h5,h6")) return;
      const text = node.textContent;
      const inline = inlineLabel.exec(text);
      if (inline) return markText(node, text.length - inline[1].length, text.length);
      if (wholeLabel.test(text)) markValueOf(valueBeside(parent));
    };
    const markPatterns = (node) => {
      for (const regex of regexes()) {
        for (const match of node.textContent.matchAll(regex)) markText(node, match.index, match.index + match[0].length);
      }
    };
    const readable = (parent) => parent && !skippedParents.has(parent.tagName) && !parent.closest("[data-powerloom-demo]") && shown(parent);
    const markTextNodes = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!readable(node.parentElement)) continue;
        markPatterns(node);
        markLabelled(node, node.parentElement);
      }
    };
    const markFields = () => {
      for (const field of document.querySelectorAll("input, textarea, select")) {
        if (skippedFields.has(field.type) || !shown(field)) continue;
        const text = fieldText(field);
        if (regexes().some((regex) => text.search(regex) >= 0)) keep(field.getBoundingClientRect(), field);
      }
    };
    const markFrames = () => {
      for (const frame of document.querySelectorAll("iframe")) {
        if (shown(frame)) keep(frame.getBoundingClientRect(), frame);
      }
    };
    const sectionSkipped = ${JSON.stringify(SECTION_LABELS)};
    const elementsMatching = (selectors) => selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)));
    const markValueSelectors = () => elementsMatching(valueSelectors).forEach((element) => markValueOf(element));
    const isSectionValue = (node) => {
      const text = node.textContent.trim();
      return text !== "" && !text.endsWith(":") && readable(node.parentElement) && !node.parentElement.matches(sectionSkipped);
    };
    const markSectionTexts = (section) => {
      const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (isSectionValue(node)) markText(node, 0, node.textContent.length);
      }
    };
    const markSections = () => elementsMatching(sectionSelectors).forEach(markSectionTexts);
    const markWholeSelectors = () => elementsMatching(wholeSelectors).filter(shown).forEach((element) => keep(element.getBoundingClientRect(), element));
    try {
      markTextNodes();
      markFields();
      markFrames();
      markValueSelectors();
      markSections();
      markWholeSelectors();
    } catch (error) {
      return { error: "Sensitive data detection failed: " + error };
    }
    return { boxes, scrollX: window.scrollX, scrollY: window.scrollY };
  }`;
}
