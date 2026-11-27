import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ActionHost } from "../models/ActionHost";
import type { ActionRun } from "../models/ActionRun";
import type { ActionDeclares } from "@powerloom/core/src/models/ActionDeclares";
import type { ActionFixture } from "./models/ActionFixture";
import type { StubRun } from "./models/StubRun";
import { LocalHostsActionProcess } from "./LocalHostsActionProcess";
import { stubScript } from "./stubScript";

export const CALLER = { actor: "agent:tester", vault: "example", runId: "run-1" };

// A folder with the stub scripts of one test file and an ActionProcess whose temporary folders are made inside it.
export async function actionFixture(host: Partial<ActionHost> = {}): Promise<ActionFixture> {
  const root = await mkdtemp(join(tmpdir(), "actions-test-"));
  const tempRoot = join(root, "temp");

  await mkdir(tempRoot);

  let written = 0;

  return {
    root,
    run: async (body: string, stub: StubRun = {}): Promise<ActionRun> => {
      const bundlePath = join(root, `stub-${++written}.js`);

      await writeFile(bundlePath, stubScript(body));

      const options = { tempRoot, maxHeapMegabytes: stub.maxHeapMegabytes };
      const actions = new LocalHostsActionProcess({ ...emptyHost(), ...host }, options, stub.localHosts ?? []);

      return actions.run(
        { bundlePath, declares: { ...nothingDeclared(), ...stub.declares }, timeoutSeconds: stub.timeoutSeconds ?? 30 },
        { input: stub.input ?? {}, context: CALLER },
        { maxInvokes: stub.maxInvokes },
      );
    },
    leftBehind: () => readdir(tempRoot),
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

export function nothingDeclared(): ActionDeclares {
  return { reads: [], writes: [], hosts: [], secrets: [] };
}

export function emptyHost(): ActionHost {
  return {
    effectOf: () => null,
    invoke: async () => ({ ok: false, error: "No action runs in this test." }),
    secretValue: async (name) => ({ ok: false, error: `There is no secret "${name}".` }),
    redactionValues: async () => [],
  };
}
