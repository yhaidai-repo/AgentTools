import { spawnSync } from "node:child_process";

// The apps image runs 2.5.6. An older Deno lacks flags ActionProcess passes (2.3 has no --deny-import and no `bundle`).
const installed = /^deno (\d+)\.(\d+)/.exec(spawnSync("deno", ["--version"], { encoding: "utf8" }).stdout ?? "");

export const NEEDS_DENO = installed && Number(installed[1]) * 100 + Number(installed[2]) >= 205 ? false : "needs Deno 2.5 or later on the PATH";
