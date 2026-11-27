import { z } from "zod";
import { MAX_TIMEOUT_SECONDS } from "../limits";
import { MAX_DECLARED_NAMES, MAX_DESCRIPTION_CHARACTERS } from "./constants";
import type { ActionManifest } from "./models/ActionManifest";

// No underscore: a tool's name is the action's with "_" for ".", so two different action names never give one tool name.
const NAME = /^[a-z][a-zA-Z0-9]*([.-][a-zA-Z0-9]+)*$/;
// A model refuses a tool name over 64 characters, and a chat names an action's tool mcp__powerloom__custom_<name>.
const MAX_NAME_CHARACTERS = 64 - "mcp__powerloom__custom_".length;
const NAME_TOO_LONG = `must be at most ${MAX_NAME_CHARACTERS} characters: its tool is custom_<name>, and with the prefix a chat adds (mcp__powerloom__) a tool name may have 64`;
// A name of the secret store, such as "patients-key"; inner spaces occur there too.
const SECRET_NAME = /^[A-Za-z0-9]([A-Za-z0-9 ._-]{0,98}[A-Za-z0-9])?$/;
const text = z.string().trim().min(1);
const names = z.array(text).max(MAX_DECLARED_NAMES);
const secretNames = z
  .array(z.string().regex(SECRET_NAME, `must be a secret's name: letters and digits, with spaces, ".", "_" or "-" between them`))
  .max(MAX_DECLARED_NAMES)
  .refine((list) => new Set(list).size === list.length, "must not list a name twice");

export const manifestSchema: z.ZodType<ActionManifest> = z.strictObject({
  name: z.string().max(MAX_NAME_CHARACTERS, NAME_TOO_LONG).regex(NAME, `must start with a lower-case letter and hold letters and digits, joined by "-" or "."`),
  version: text,
  description: text.max(MAX_DESCRIPTION_CHARACTERS),
  entry: z
    .string()
    .regex(/\.ts$/, "must be a TypeScript file (.ts)")
    .transform((path) => path.replace(/^\.\//, "")),
  effect: z.enum(["read", "write", "destructive"]),
  needsPersonYes: z.boolean(),
  reads: names,
  writes: names,
  hosts: names,
  secrets: secretNames,
  timeoutSeconds: z.number().positive().max(MAX_TIMEOUT_SECONDS),
});
