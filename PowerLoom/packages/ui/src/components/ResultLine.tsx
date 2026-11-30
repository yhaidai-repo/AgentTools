import React from "react";
import type { ActionResult } from "../models/ActionResult";
import { LocalText } from "./LocalText";

// An action's answer beside its buttons: teal when it worked, rose when it didn't. A link, when there is one, follows the text.
export function ResultLine({ result }: { result: ActionResult | null }) {
  if (!result) {
    return null;
  }

  return (
    <span className={result.ok ? "result-ok" : "result-error"}>
      <LocalText text={result.message} />
      {result.pageLink && <> <a href={result.pageLink.href} target="_blank" rel="noopener noreferrer">{result.pageLink.label}</a></>}
    </span>
  );
}
