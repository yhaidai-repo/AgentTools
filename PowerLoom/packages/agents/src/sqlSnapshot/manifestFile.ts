import type { SnapshotManifest } from "@powerloom/sql";
import { z } from "zod";

const include = z.object({ tables: z.array(z.string().min(1)).min(1), where: z.string().optional() });
const scrub = z.object({ column: z.string().min(1), mode: z.enum(["null", "constant", "keep"]), value: z.string().optional(), reason: z.string().optional() });
const manifest = z.object({
  name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "use letters, digits, dot, dash or underscore"),
  source: z.object({ connection: z.string().min(1), database: z.string().min(1).optional() }),
  include: z.array(include).min(1),
  exclude: z.array(z.string().min(1)).optional(),
  nullify: z.array(z.string().min(1)).optional(),
  scrub: z.array(scrub).optional(),
});

// The manifest a vault file holds, or what is wrong with it in words the agent can act on.
export function parseManifest(text: string): { ok: true; manifest: SnapshotManifest } | { ok: false; message: string } {
  const json = parseJson(text);

  if (json === undefined) {
    return { ok: false, message: "The manifest is not valid JSON." };
  }

  const parsed = manifest.safeParse(json);

  if (parsed.success) {
    return { ok: true, manifest: parsed.data };
  }

  return { ok: false, message: `The manifest is not valid: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "manifest"}: ${issue.message}`).join("; ")}` };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
