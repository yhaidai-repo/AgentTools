import type { PageRef } from "../models/PageRef";

// The prefixes of the local items (localItemIds ItemPrefix) and findings.
const ITEM_ID = /^(?:RT|AT|DT|HT|TT|TR|XT|RR|Q|F)-\d+(?:-\d+)?$/;
const NUMBERED_NAME = /^(RUN|FX|PBI)-(\d+)$/;

// The page a written id such as RUN-8870, FX-12, PBI-5 or an item id (AT-3, Q-12) belongs to; null for any other name.
export function pageRefOfName(name: string): PageRef | null {
  const numbered = NUMBERED_NAME.exec(name);

  if (numbered) {
    return numberedRef(numbered[1]!, numbered[2]!, name);
  }

  return ITEM_ID.test(name) ? { kind: "task", key: name } : null;
}

function numberedRef(prefix: string, digits: string, name: string): PageRef {
  if (prefix === "RUN") {
    return { kind: "run", key: digits };
  }

  return prefix === "FX" ? { kind: "execution", key: name } : { kind: "pbi", key: digits };
}
