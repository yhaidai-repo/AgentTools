// Builds a Node service into <app>/dist: one ESM bundle per entry, with the code they share in chunks. Run from the app's
// folder with its entries, e.g. `node ../../scripts/bundleService.mjs src/main.ts src/proxy/proxyMain.ts`.
// Workspace code (@powerloom/*, @agenttools/*, relative files) is bundled; every other package stays an import that Node
// resolves from /app/node_modules at runtime, so native modules, package-relative files and optional peers keep working.
import { build } from "esbuild";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";

const OUT_DIR = "dist";
const WORKSPACE_SCOPES = /^@(powerloom|agenttools)\//;
const BARE_SPECIFIER = /^[^./]/;

// A bundled CommonJS module calls `require`, which an ES module lacks: each output file gets one bound to its own URL.
const REQUIRE_BANNER = 'import { createRequire as createBundleRequire } from "node:module";\nconst require = createBundleRequire(import.meta.url);';

const externalPackages = {
  name: "external-packages",
  setup(builder) {
    builder.onResolve({ filter: BARE_SPECIFIER }, (args) => (isExternalImport(args) ? { path: args.path, external: true } : undefined));
  },
};

// An entry point is a file path (on Windows "D:\…", which looks bare), never a package.
function isExternalImport(args) {
  return args.kind !== "entry-point" && !WORKSPACE_SCOPES.test(args.path);
}

function entriesFromArguments(args) {
  if (args.length === 0) {
    throw new Error("Name the service's entry files, e.g. src/main.ts");
  }

  return args.map((entry) => resolve(entry));
}

async function bundle(entryPoints) {
  const outdir = resolve(OUT_DIR);

  await rm(outdir, { recursive: true, force: true });

  return build({
    entryPoints,
    outbase: resolve("src"),
    outdir,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    splitting: true,
    chunkNames: "chunks/[name]-[hash]",
    keepNames: true,
    minify: false,
    sourcemap: "external",
    banner: { js: REQUIRE_BANNER },
    plugins: [externalPackages],
    logLevel: "warning",
  });
}

await bundle(entriesFromArguments(process.argv.slice(2)));
