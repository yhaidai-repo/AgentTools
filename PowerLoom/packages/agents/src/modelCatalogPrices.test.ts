import assert from "node:assert/strict";
import { it } from "node:test";
import { modelCatalog } from "@agenttools/config";
import { PriceBook } from "@agenttools/usage";

const book = new PriceBook();
const TODAY = new Date();

it("prices every catalog model, so no choosable model runs at the dearest fallback", () => {
  const unpriced = modelCatalog().filter((entry) => book.priceFor(entry.model, TODAY) === null).map((entry) => entry.model);

  assert.deepEqual(unpriced, []);
});

it("has no stand-in number in a catalog model's price", () => {
  const stoodIn = modelCatalog().flatMap((entry) => {
    const placeholder = book.priceFor(entry.model, TODAY)?.placeholder;

    return placeholder ? [`${entry.model}: ${placeholder}`] : [];
  });

  assert.deepEqual(stoodIn, [], "enter the real price in AgentUsage prices.json and drop the placeholder marker");
});

it("prices the models GSD's roles name for every provider", () => {
  for (const model of ["claude-opus-5-5", "claude-haiku-5-5", "gpt-6.1-sol"]) {
    assert.notEqual(book.priceFor(model, TODAY), null, model);
  }
});
