import { z } from "zod";
import { MAX_TIMEOUT_SECONDS } from "../limits";
import { MAX_DECLARED_NAMES, MAX_DESCRIPTION_CHARACTERS } from "./constants";
import type { ActionManifest } from "./models/ActionManifest";

// No underscore: a tool's name is the action's with "_" for ".", so two different action names never give one tool name.
const NAME = /^[a-z][a-zA-Z0-9]*([.-][a-zA-Z0-9]+)*$/;
// A name of the secret store, such as "patients-key"; inner spaces occur there too.
const SECRET_NAME = /^[A-Za-z0-9]([A-Za-z0-9 ._-]{0,98}[A-Za-z0-9])?$/;
const text = z.string().trim().min(1);
const names = z.array(text).max(MAX_DECLARED_NAMES);
const secretNames = z
  .array(z.string().regex(SECRET_NAME, `must be a secret's name: letters and digits, with spaces, ".", "_" or "-" between them`))
  .max(MAX_DECLARED_NAMES)
  .refine((list) => new Set(list).size === list.length, "must not list a name twice");

export const manifestSchema: z.ZodType<ActionManifest> = z.strictObject({
  name: z.string().max(64).regex(NAME, `must start with a lower-case letter and hold letters and digits, joined by "-" or "."`),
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
