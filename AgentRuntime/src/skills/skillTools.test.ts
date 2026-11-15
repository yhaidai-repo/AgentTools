import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSkillTools } from "./skillTools";

const [useSkill] = createSkillTools([{ name: "csv-export", description: "Export CSV", body: "# CSV export" }]);

describe("use_skill", () => {
  it("loads a skill named by skill, as the models send it, or by name, its earlier field", async () => {
    assert.equal((await useSkill.handler({ skill: "csv-export" })).text, "# CSV export");
    assert.equal((await useSkill.handler({ name: "csv-export" })).text, "# CSV export");
  });

  it("asks for the skill when neither is given, and refuses an unknown one", async () => {
    const missing = await useSkill.handler({});
    const unknown = await useSkill.handler({ skill: "nope" });

    assert.equal(missing.isError, true);
    assert.match(missing.text, /use_skill\(skill: "<name>"\)/);
    assert.equal(unknown.isError, true);
  });
});
