import type { PageRef } from "../models/PageRef";
import { pageRefOfName } from "./pageRefOfName";

const WRITTEN_REF = /\b(?:RUN|FX|PBI)-\d+\b/g;

// The RUN-n, FX-n and PBI-n ids written anywhere in a text.
export function pageRefsOfText(text: string): PageRef[] {
  return (text.match(WRITTEN_REF) ?? []).map(pageRefOfName).filter((ref): ref is PageRef => ref !== null);
}
