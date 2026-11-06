import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { NameLists } from "./models/NameLists";

// A word alone says little: Mark, Bill and Grace are everyday words too. A name is a first name followed by a surname, or
// "Surname, First". The lists stay here, in the runner: the page sends its capitalised runs, and only what they confirm
// goes back in the script that hides them. Two-letter words (In, An, Ok) are in the census lists but aren't first names
// on a page.
const NAMES_DIR = new URL("./names/", import.meta.url);
const SHORTEST_FIRST_NAME = 3;
const MOST_RUNS = 2000;
const WORD = "[A-Z][A-Za-z'’-]+";
const NAME_RUN = new RegExp(`\\b${WORD}(?:,?\\s+(?:[A-Z]\\.?\\s+)?${WORD})+`, "g");
const NAME_PAIR = new RegExp(`(${WORD})(,?)(\\s+(?:[A-Z]\\.?\\s+)?)(?=(${WORD}))`, "g");

let lists: Promise<NameLists> | null = null;

/** browser_evaluate source: the capitalised word runs in the page's visible text and fields. */
export const NAME_RUNS_SCRIPT = `() => {
  const pattern = new RegExp(${JSON.stringify(NAME_RUN.source)}, "g");
  const runs = new Set();
  const skippedParents = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"]);
  const shown = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
  const readable = (parent) => parent && !skippedParents.has(parent.tagName) && !parent.closest("[data-powerloom-demo]") && shown(parent);
  const collect = (text) => { for (const match of text.matchAll(pattern)) runs.add(match[0]); };
  try {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (readable(node.parentElement)) collect(node.textContent);
    }
    for (const field of document.querySelectorAll("input, textarea")) {
      if (field.type !== "password" && shown(field)) collect(field.value);
    }
  } catch (error) {
    return { error: "Name detection failed: " + error };
  }
  return { runs: Array.from(runs).slice(0, ${MOST_RUNS}) };
}`;

export function loadNameLists(): Promise<NameLists> {
  lists ??= readLists();

  return lists;
}

async function readLists(): Promise<NameLists> {
  const [firstNames, surnames] = await Promise.all([readList("first-names.txt"), readList("surnames.txt")]);

  return { firstNames, surnames };
}

async function readList(file: string): Promise<Set<string>> {
  const text = await readFile(fileURLToPath(new URL(file, NAMES_DIR)), "utf8");

  return new Set(text.split(/\r?\n/).filter(Boolean));
}

/** The names in the runs, as the page writes them, each once. */
export function namesIn(runs: readonly string[], names: NameLists): string[] {
  return [...new Set(runs.flatMap((run) => namesInRun(run, names)))];
}

function namesInRun(run: string, names: NameLists): string[] {
  return [...run.matchAll(NAME_PAIR)].filter((pair) => isName(pair[1], pair[4], pair[2] === ",", names)).map((pair) => pair[1] + pair[2] + pair[3] + pair[4]);
}

function isName(left: string, right: string, isSurnameFirst: boolean, names: NameLists): boolean {
  const [first, surname] = isSurnameFirst ? [right, left] : [left, right];

  return first.length >= SHORTEST_FIRST_NAME && names.firstNames.has(first.toLowerCase()) && names.surnames.has(surname.toLowerCase());
}
