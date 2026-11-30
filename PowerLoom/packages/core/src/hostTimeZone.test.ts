import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostTimeZone } from "./hostTimeZone";

describe("the zone of the PC PowerLoom runs on", () => {
  it("is the IANA id POWERLOOM_TIME_ZONE names", () => {
    assert.equal(hostTimeZone({ POWERLOOM_TIME_ZONE: "Asia/Bangkok" }), "Asia/Bangkok");
    assert.equal(hostTimeZone({ POWERLOOM_TIME_ZONE: " Europe/Kyiv " }), "Europe/Kyiv");
  });

  it("is UTC when it is missing, empty or not a zone", () => {
    for (const environment of [{}, { POWERLOOM_TIME_ZONE: "" }, { POWERLOOM_TIME_ZONE: "  " }, { POWERLOOM_TIME_ZONE: "Mars/Base" }, { POWERLOOM_TIME_ZONE: "FLE Standard Time" }]) {
      assert.equal(hostTimeZone(environment), "UTC", JSON.stringify(environment));
    }
  });
});
