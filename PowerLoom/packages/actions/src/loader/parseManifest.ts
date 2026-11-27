import type { Outcome } from "@powerloom/action-sdk/protocol";
import type { z } from "zod";
import { MANIFEST_FILE } from "./constants";
import { manifestSchema } from "./manifestSchema";
import type { ActionManifest } from "./models/ActionManifest";
import { parsedJson } from "./parsedJson";

export function parseManifest(text: string): Outcome<ActionManifest> {
  // Windows editors may start a file with a byte order mark, which JSON doesn't allow.
  const json = parsedJson(text.replace(/^﻿/, ""));

  if (json === undefined) {
    return { ok: false, error: `${MANIFEST_FILE} isn't valid JSON.` };
  }

  const parsed = manifestSchema.safeParse(json);

  if (!parsed.success) {
    return { ok: false, error: `${MANIFEST_FILE}: ${parsed.error.issues.map(described).join("; ")}.` };
  }

  return { ok: true, value: parsed.data };
}

function described(issue: z.core.$ZodIssue): string {
  const field = issue.path.join(".");

  return field === "" ? issue.message : `"${field}": ${issue.message}`;
}
