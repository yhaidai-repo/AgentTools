import assert from "node:assert/strict";
import { test } from "node:test";
import { fillPlaceholders, placeholderNames } from "./secretPlaceholders";

test("finds each named secret once", () => {
  assert.deepEqual(placeholderNames(["{{secret:a}} and {{secret:b|basic}}", "{{secret:a}}", "plain"]), ["a", "b"]);
});

test("fills a value, a Basic form of a raw key, and keeps a stored Basic token and an unknown name", () => {
  const stored = Buffer.from("user:pass").toString("base64");
  const values = new Map([["key", "raw-key"], ["token", stored]]);

  assert.equal(fillPlaceholders("k={{secret:key}}", values), "k=raw-key");
  assert.equal(fillPlaceholders("{{secret:key|basic}}", values), `Basic ${Buffer.from(":raw-key").toString("base64")}`);
  assert.equal(fillPlaceholders("{{secret:token|basic}}", values), `Basic ${stored}`);
  assert.equal(fillPlaceholders("{{secret:other}}", values), "{{secret:other}}");
});
