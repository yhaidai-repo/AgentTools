import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readVaultRules, RULES_FILE } from "./vaultRules";

const VAULT = "demo";
const PHI = { patterns: [{ source: "MRN\\d+", flags: "gi" }], labels: ["Patient #"], valueSelectors: [".mrn"], sectionSelectors: ["#chart"], wholeSelectors: ["canvas"] };

let root = "";
let prior: string | undefined;

async function writeRules(content: string): Promise<void> {
  await writeFile(join(root, VAULT, RULES_FILE), content);
}

async function problemOf(content: string): Promise<string> {
  await writeRules(content);

  const read = await readVaultRules(VAULT, ["phi"]);

  assert.ok("problem" in read, "expected a problem");

  return read.problem;
}

describe("vault sensitive rules", () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "vault-rules-"));
    prior = process.env.VAULTS_DIR;
    process.env.VAULTS_DIR = root;

    await mkdir(join(root, VAULT));
  });

  afterEach(async () => {
    if (prior === undefined) {
      delete process.env.VAULTS_DIR;
    } else {
      process.env.VAULTS_DIR = prior;
    }

    await rm(root, { recursive: true, force: true });
  });

  it("needs no file when no type without built-in rules is in use", async () => {
    const read = await readVaultRules(VAULT, ["hostnames", "secrets"]);

    assert.ok("rules" in read);
    assert.deepEqual(read.rules.patterns, []);
    assert.deepEqual(read.rules.wholeSelectors, []);
  });

  it("needs no file when the vault folder isn't mounted either", async () => {
    const read = await readVaultRules("not-there", ["addresses"]);

    assert.ok("rules" in read);
  });

  it("reads the section of the type", async () => {
    await writeRules(JSON.stringify({ phi: PHI }));

    const read = await readVaultRules(VAULT, ["hostnames", "phi"]);

    assert.ok("rules" in read);
    assert.deepEqual(read.rules, PHI);
  });

  it("defaults the lists that are left out, and the flags of a pattern to global", async () => {
    await writeRules(JSON.stringify({ phi: { patterns: [{ source: "MRN\\d+" }] } }));

    const read = await readVaultRules(VAULT, ["phi"]);

    assert.ok("rules" in read);
    assert.deepEqual(read.rules.patterns, [{ source: "MRN\\d+", flags: "g" }]);
    assert.deepEqual(read.rules.labels, []);
  });

  it("makes a pattern global when its flags leave that out", async () => {
    await writeRules(JSON.stringify({ phi: { patterns: [{ source: "MRN", flags: "i" }] } }));

    const read = await readVaultRules(VAULT, ["phi"]);

    assert.ok("rules" in read);
    assert.equal(read.rules.patterns[0].flags, "ig");
  });

  for (const kind of ["patterns", "labels", "valueSelectors", "sectionSelectors", "wholeSelectors"]) {
    it(`accepts a section with only ${kind}`, async () => {
      const only = kind === "patterns" ? [{ source: "x", flags: "g" }] : ["x"];

      await writeRules(JSON.stringify({ phi: { [kind]: only } }));

      const read = await readVaultRules(VAULT, ["phi"]);

      assert.ok("rules" in read);
    });
  }

  it("reports a vault folder that isn't mounted", async () => {
    const read = await readVaultRules("missing-vault", ["phi"]);

    assert.ok("problem" in read);
    assert.match(read.problem, /isn't mounted/);
    assert.match(read.problem, /sensitive-rules\.json/);
  });

  it("reports a missing file, naming the file", async () => {
    const read = await readVaultRules(VAULT, ["phi"]);

    assert.ok("problem" in read);
    assert.match(read.problem, /sensitive-rules\.json is missing/);
  });

  it("reports invalid JSON", async () => {
    assert.match(await problemOf("{ not json"), /isn't valid JSON/);
  });

  it("reports a file that doesn't match the schema", async () => {
    assert.match(await problemOf(JSON.stringify({ phi: { labels: "Patient" } })), /isn't valid: phi\.labels/);
  });

  it("reports a missing section, naming the type", async () => {
    assert.match(await problemOf(JSON.stringify({ other: PHI })), /no section for the sensitive type phi/);
  });

  it("reports a pattern that isn't a regular expression, naming the type", async () => {
    const problem = await problemOf(JSON.stringify({ phi: { patterns: [{ source: "(unclosed", flags: "g" }] } }));

    assert.match(problem, /phi section/);
    assert.match(problem, /valid regular expression/);
  });

  it("reports flags a regular expression rejects", async () => {
    assert.match(await problemOf(JSON.stringify({ phi: { patterns: [{ source: "x", flags: "zz" }] } })), /valid regular expression/);
  });

  it("reports a section without any rule", async () => {
    assert.match(await problemOf(JSON.stringify({ phi: { labels: [] } })), /phi section of sensitive-rules\.json has no rules/);
  });
});
