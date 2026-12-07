import { join } from "node:path";
import { checkContent } from "@powerloom/vault";
import { z } from "zod";

const request = z.object({ path: z.string().min(1), content: z.string(), previousPath: z.string().min(1).optional() });

// `POST /vault/lint`: what the sent content adds to the vault's committed note, in the shape of `vault-lint check --json`.
export async function vaultLintAnswer(vaultsRoot: string, vault: string, body: unknown): Promise<{ status: number; body: object }> {
  const parsed = request.safeParse(body);

  if (!parsed.success) {
    return { status: 400, body: { error: "send path and content as JSON" } };
  }

  const run = await checkContent(join(vaultsRoot, vault), parsed.data);

  return "problem" in run ? { status: 400, body: { error: run.problem } } : { status: 200, body: run };
}
