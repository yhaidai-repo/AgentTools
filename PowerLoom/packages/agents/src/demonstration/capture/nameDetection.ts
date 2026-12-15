import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { packageFolder } from "@powerloom/core/src/packageFolder";
import type { NameLists } from "./models/NameLists";

// A word alone says little: Mark, Bill and Grace are everyday words too. A name is a first name followed by a surname, or
// "Surname, First". The lists stay here, in the runner: the page sends its capitalised runs, and only what they confirm
// goes back in the script that hides them. Two-letter words (In, An, Ok) are in the census lists but aren't first names
// on a page.
const NAMES_DIR = join(packageFolder("@powerloom/agents"), "src", "demonstration", "capture", "names");
const SHORTEST_FIRST_NAME = 3;
const MOST_RUNS = 2000;
const WORD = "[A-Z][A-Za-z'’-]+";
const NAME_RUN = new RegExp(`\\b${WORD}(?:,?\\s+(?:[A-Z]\\.?\\s+)?${WORD})+`, "g");
const NAME_PAIR = new RegExp(`(${WORD})(,?)(\\s+(?:[A-Z]\\.?\\s+)?)(?=(${WORD}))`, "g");
const NEXT_WORD = new RegExp(`^,?\\s+(${WORD})`);

// Facility names fill the same two slots ("Morris View", "Crystal Lake Rehabilitation"): these lists come from the facility
// titles of the PVS dev database. Everyday surnames (Park, Hill, King, Woods) stay out on purpose: a place hidden by mistake
// costs less than a person shown by mistake.
const PLACE_WORDS = new Set(["at", "center", "centre", "county", "court", "creek", "heaven", "heights", "lake", "manor", "palm", "peak", "peaks", "point", "pointe", "square", "tower", "towers", "valley", "view", "villa", "village"]);
const ORGANISATION_WORDS = new Set(["center", "centre", "healthcare", "hospital", "inc", "llc", "management", "nursing", "rehab", "rehabilitation", "snf"]);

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
  const text = await readFile(join(NAMES_DIR, file), "utf8");

  return new Set(text.split(/\r?\n/).filter(Boolean));
}

/** The names in the runs, as the page writes them, each once. */
export function namesIn(runs: readonly string[], names: NameLists): string[] {
  return [...new Set(runs.flatMap((run) => namesInRun(run, names)))];
}

function namesInRun(run: string, names: NameLists): string[] {
  return [...run.matchAll(NAME_PAIR)].filter((pair) => isName(pair[1], pair[4], pair[2] === ",", names) && !startsOrganisation(run, pair)).map((pair) => pair[1] + pair[2] + pair[3] + pair[4]);
}

function isName(left: string, right: string, isSurnameFirst: boolean, names: NameLists): boolean {
  const [first, surname] = isSurnameFirst ? [right, left] : [left, right];

  return first.length >= SHORTEST_FIRST_NAME && names.firstNames.has(first.toLowerCase()) && names.surnames.has(surname.toLowerCase()) && !PLACE_WORDS.has(surname.toLowerCase());
}

function startsOrganisation(run: string, pair: RegExpExecArray): boolean {
  const afterPair = run.slice(pair.index + pair[0].length + pair[4].length);
  const nextWord = NEXT_WORD.exec(afterPair)?.[1];

  return nextWord !== undefined && ORGANISATION_WORDS.has(nextWord.toLowerCase());
}
