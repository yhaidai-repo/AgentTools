import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { expandImageName, generalImage, imageNamed, readImageCatalog } from "./imageCatalog";

function catalogFile(content: unknown): string {
  const path = join(mkdtempSync(join(tmpdir(), "catalog-")), "sandbox-images.json");

  writeFileSync(path, JSON.stringify(content));

  return path;
}

test("without a file the catalog is the general image", () => {
  assert.deepEqual(readImageCatalog(undefined, {}), [generalImage({})]);
  assert.equal(generalImage({}).image, "powerloom-sandbox:dev");
  assert.equal(generalImage({ COMPOSE_PROJECT_NAME: "powerloom", IMAGE_TAG: "live" }).image, "powerloom-sandbox:live");
});

test("a vault picks by name; empty is the first entry; an unknown name is no image", () => {
  const catalog = readImageCatalog(catalogFile({ images: [{ name: "general", image: "powerloom-sandbox" }, { name: "java", image: "team/sandbox-java:1", description: "JDK 21" }, { name: "" }] }));

  assert.deepEqual(catalog.map((entry) => entry.name), ["general", "java"]);
  assert.equal(imageNamed(catalog, "")?.image, "powerloom-sandbox");
  assert.equal(imageNamed(catalog, "java")?.image, "team/sandbox-java:1");
  assert.equal(imageNamed(catalog, "go"), null);
});

test("an image name takes the compose project and the tag of its stack, with defaults for what is unset", () => {
  const template = "${COMPOSE_PROJECT_NAME}-sandbox:${IMAGE_TAG:-dev}";

  assert.equal(expandImageName(template, { COMPOSE_PROJECT_NAME: "powerloom" }), "powerloom-sandbox:dev");
  assert.equal(expandImageName(template, { COMPOSE_PROJECT_NAME: "powerloom-flowdev", IMAGE_TAG: "try" }), "powerloom-flowdev-sandbox:try");
  assert.equal(expandImageName(template, { COMPOSE_PROJECT_NAME: "powerloom", IMAGE_TAG: " " }), "powerloom-sandbox:dev");
  assert.equal(expandImageName("team/sandbox-java:1", {}), "team/sandbox-java:1");
});

test("the catalog file names its images after the stack", () => {
  const path = catalogFile({ images: [{ name: "general", image: "${COMPOSE_PROJECT_NAME}-sandbox:${IMAGE_TAG:-dev}" }, { name: "java", image: "team/sandbox-java:1" }] });
  const catalog = readImageCatalog(path, { COMPOSE_PROJECT_NAME: "powerloom-flowdev" });

  assert.deepEqual(catalog.map((entry) => entry.image), ["powerloom-flowdev-sandbox:dev", "team/sandbox-java:1"]);
});
