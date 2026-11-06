import type { SensitiveType } from "@powerloom/core";
import { detectionWithNames } from "./sensitiveRules";

/** browser_evaluate source: the boxes of what `types` hide, in CSS pixels of the viewport, as tight as the text allows: the
 *  matched characters, a field's own box, the text beside a label. An iframe can't be read, so its whole box counts. Any
 *  failure comes back as `error`, so a caller can refuse the capture instead of taking it unchecked. */
export function sensitiveBoxesScript(types: readonly SensitiveType[], names: readonly string[] = []): string {
  return `() => {
    const { patterns, labels } = ${JSON.stringify(detectionWithNames(types, names))};
    const boxes = [];
    const regexes = () => patterns.map((pattern) => new RegExp(pattern.source, pattern.flags));
    const names = labels.map((label) => label.replace(/[-]/g, "\\\\-").replace(/\\s+/g, "\\\\s+")).join("|");
    const wholeLabel = new RegExp("^\\\\s*(?:" + names + ")\\\\s*[*#]?\\\\s*:?\\\\s*$", "i");
    const inlineLabel = new RegExp("^\\\\s*(?:" + names + ")\\\\s*:\\\\s*(\\\\S.*)$", "i");
    const skippedFields = new Set(["hidden", "checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "password"]);
    const skippedParents = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
    const keep = (rect) => { if (rect.width > 0 && rect.height > 0) boxes.push([rect.x, rect.y, rect.width, rect.height]); };
    const shown = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
    const isField = (element) => ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName);
    const fieldText = (field) => field.tagName === "SELECT" ? (field.selectedOptions[0]?.textContent ?? "") : field.value;
    const markRange = (range) => Array.from(range.getClientRects()).forEach(keep);
    const markText = (node, start, end) => {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, end);
      markRange(range);
    };
    const markContents = (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      markRange(range);
    };
    const markValueOf = (element) => {
      if (!element || !shown(element)) return;
      if (!isField(element)) return markContents(element);
      if (fieldText(element).trim()) keep(element.getBoundingClientRect());
    };
    const valueBeside = (element) => element.closest("label")?.control ?? element.nextElementSibling;
    const markLabelled = (node, parent) => {
      if (!names) return;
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
        if (regexes().some((regex) => text.search(regex) >= 0)) keep(field.getBoundingClientRect());
      }
    };
    const markFrames = () => {
      for (const frame of document.querySelectorAll("iframe")) {
        if (shown(frame)) keep(frame.getBoundingClientRect());
      }
    };
    try {
      markTextNodes();
      markFields();
      markFrames();
    } catch (error) {
      return { error: "Sensitive data detection failed: " + error };
    }
    return { boxes, scrollX: window.scrollX, scrollY: window.scrollY };
  }`;
}
