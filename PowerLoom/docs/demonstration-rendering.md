# Demonstration rendering: scenario, renderer, demo vault, quality gate

Design note for the Demonstration agent's GIF pipeline (2026-10-30). It replaces the recorded slideshow
(`start_guide_gif` / `stop_guide_gif` / `add_guide_gif`), whose output the user rejected: one masked screenshot per step,
crops, zooms and masks chosen by the model per frame, live vault data hidden under solid boxes, and nothing between the
model's choices and the person.

## The four parts
1. **Scenario**: the agent describes the walkthrough as data (start URL, steps, end state). It no longer drives the
   browser step by step for a GIF.
2. **Renderer**: PowerLoom executes the scenario in a fresh browser case with fixed viewport, theme, timing, cursor
   motion, click pulse, typing rate and captions, and encodes the GIF the same way every time.
3. **Demo vault**: demonstrations run against a vault seeded with neutral data, so no frame needs a mask.
4. **Quality gate**: a deterministic check of the render. A failing render is never saved as media; the gate report is
   stored, and the task ends blocked with the reasons unless a later render of the same scenario passes.

## Scenario (`packages/agents/src/demonstration/scenario/scenarioSchema.ts`)
```json
{
  "name": "save-package-hosts",
  "title": "Save the sandbox package hosts",
  "startUrl": "http://localhost:3100/settings",
  "steps": [
    { "action": "click", "target": { "role": "tab", "name": "Data" }, "caption": "Open Data" },
    { "action": "type", "target": { "label": "Package hosts" }, "text": "api.nuget.org", "caption": "List the hosts" },
    { "action": "click", "target": { "role": "button", "name": "Save" }, "caption": "Save" },
    { "action": "wait", "text": "Saved." }
  ],
  "endState": { "path": "/settings", "visibleText": ["Saved."] }
}
```
| Action | Fields | What the renderer does |
|---|---|---|
| `navigate` | `url` (allowed origin) | loads the page; the cursor stays |
| `click` | `target` | moves the cursor to the target's centre, pulses, clicks |
| `type` | `target`, `text`, `submit?` | moves and clicks into the field, types at a fixed rate |
| `select` | `target`, `value` | moves, pulses, selects the option |
| `press` | `key` | presses the key (Enter, Escape, Tab, arrows) |
| `wait` | `text` | waits until the text is on the page (at most 10 s) |
| `highlight` | `target` | outlines the target and holds |
| `caption` | `text` | holds the current view with the caption |

- Every step but `wait` takes an optional `caption` (at most 80 characters) shown in a band at the bottom of the frame.
- A **target** is `{ role, name }` (accessible role and name), `{ label }` (a form field's label) or `{ text }` (visible
  text). Never coordinates, never snapshot refs: the renderer resolves the target itself, and it must match exactly one
  visible element.
- Optional `signIn` for an app behind a login: `url` (the sign-in page, the start page when left out), 1–3 `fields` (a target and the
  dev-secrets `valueName`, never a value) and `signedInText`, which shows only once signed in. Enter after the last field submits.
- At most 20 steps. `endState` states the result the GIF must end on: optional `path` (the page's path) and 1–5 texts
  that must be visible in the final frame.
- Validation (`validateScenario.ts`) parses the shape with zod, then refuses URLs outside the task's allowed origins,
  a `type` without text, an end state without text, and a plan whose worst-case duration or frame count exceeds the limits.

## Renderer (`scenario/ScenarioRenderer.ts`, `scenario/framePlan.ts`, `scenario/timing.ts`)
- Uses only the browser tool interface (`browser_open`, Playwright MCP calls, the masked screenshot of the capture
  boundary, `browser_close`); nothing under `packages/agents/src/browser/` changes. Targets become Playwright selectors
  (`internal:role=button[name="Save"i]`, `internal:label=…`, `internal:text=…`) passed as the tools' `target`.
- Fixed setup, every render: a new case, viewport 1280×800, light colour scheme, reduced motion, the task's start
  cookies on the entry origin (how the demo vault is selected), the scenario's sign-in, then the start URL.
- Sign-in runs off camera: `browser_type_secret` fills each field, so DevHub and the browser service hold the values and no
  frame is taken until the start URL opens. A failed sign-in fails the render with the field and the reason.
- Per step: scroll the target into view and read its box; take one screenshot with the caption (and highlight) drawn
  by the page; plan the frames on it (hold, eased cursor motion, click pulse); perform the action; wait a fixed settle
  time. Typing fills the field in at most 8 growing prefixes, one screenshot each, timed at a fixed rate per character.
- After the last step: settle, final screenshot without caption, end-state probe (path, visible texts), final hold.
- Composition draws the cursor and pulse on the downscaled screenshot (960 px wide). Encoding: a frame that changes more
  than a fifth of the pixels (a new page) is drawn whole with a new palette; the frames after it draw only their changed
  pixels in that palette, the rest transparent (small files). A shared palette means a pixel always returns to the same
  colour, so neither an old page nor the cursor leaves a mark. Identical frames merge into one longer frame; loops
  forever, no metadata.
- All timings and limits live in `scenario/timing.ts`; the frame plan is a pure function, unit-tested without a browser.

## Demo vault (`scripts/seed-demo-vault.mts`)
- Creates (or refreshes) a vault named `demo` with neutral content only: local PBIs with generic titles (DEMO project
  keys), a few agent tasks, sandbox settings with public package hosts, and two sample problem reports. No customer,
  project or person names. Idempotent: fixed ids, re-running restores the seeded state (renders may change it).
- A demonstration selects it through the task's start cookies (`powerloom_vault=demo` for the PowerLoom UI), set by the
  renderer before the first frame. The task form has a field for them.
- The vault's folder comes from the templates through the normal Add vault path when the backend is reachable; the
  script reports what it did.

## Quality gate (`gate/qualityGate.ts`)
The render passes only when all hold:
- every step ran without a tool error and every target resolved to exactly one visible element;
- no frame needed a mask (no filled password field, no task mask selector on screen). An empty password field doesn't count:
  a render's case is new, with no saved password to autofill. Static screenshots still mask every password field. Sensitive
  values hidden with a solid blur don't count: they are reported as `hiddenRegions`, apart from `maskedRegions`;
- frames ≤ 700, duration ≤ 75 s, GIF ≤ 8 MB (the writer's per-GIF limit), every screenshot the fixed viewport size;
- the final page's path matches `endState.path` (when given) and every `endState.visibleText` is visible;
- the final frame is not blank (more than one colour).

Result: `GuideGateReport` (core `demonstrations/models`) with the checks, per-step outcomes and problems. It is kept in
the task's checkpoint, in the package (`manifest.json` `gateReports`, `verification.md`) and on each saved GIF.
A failing report blocks the task with its reasons (writer settlement `blocked`), unless a later render of the same
scenario name passes. A passing render saves `images/<name>.gif` and `images/<name>-result.png` (the final frame), both
approved by the gate.

## Real names
A word alone is no name: Mark, Bill and Grace are everyday words. A name is a first name followed by a surname, or "Surname,
First", from `capture/names/`: first names from the 1990 US census (`dist.male.first`, `dist.female.first`), surnames from the 2010
census (`Names_2010Census.csv`, at least 100 people each). The lists stay in the runner: the page sends its capitalised word runs
and only confirmed names go into the hiding script. A value beside a name label is hidden whatever it is. Names outside these US
lists, and names split across elements, are found only by their labels.

## Finishing the task
- A passing render is not a finished task: `write_demonstration` must save a ready guide, and `write_result` refuses `complete`
  until it has, so the agent fixes what was refused while it can still act. A ready guide still needs fresh `browser_snapshot`
  evidence of each page; a render doesn't count as one.
- Re-run (startOver) clears the task's checkpoint: its report, images and gate reports, and the previous package isn't shown.

## What the agent decides
- Which workflow to show, its steps, targets, typed values, captions and the stated end state.
- The guide text, the static screenshots it takes besides the render, and the report.
- Whether to re-render after reading a gate failure (fix the scenario, not the frames).

## What the agent no longer decides
- Crops, zooms, camera moves, per-frame masks or regions, frame timing, cursor positions, pulse placement, GIF width,
  palette or approval of a GIF. `start_guide_gif`, `stop_guide_gif` and `add_guide_gif` are gone.

## Sensitive data types
PowerLoom hides sensitive data in screenshots and GIFs by type.
- Known types: `server-names`, `hostnames`, `real-names`, `secrets`, `addresses`, `phi`. Any other value is refused.
- PowerLoom-wide types: `server-names`, `hostnames`, `real-names`, `secrets`, `addresses`, all hidden by default. One setting for
  every vault (Configuration → Agents → Sensitive data, `operations_saveSettings`, setting `alwaysHiddenTypes` in the
  `operations` record) can untick any of them except `secrets`, which is always hidden and cannot be turned off.
- A vault adds types in Configuration → Agents → Sensitive data (`sensitive_saveSettings`, setting `sensitive`); a task adds
  types with `sensitiveTypes` in its demonstration input.
- Effective list = PowerLoom-wide setting (secrets always) + vault + task, in that order, without repeats
  (`effectiveSensitiveTypes`). A vault or a task cannot remove a type; the vault form offers only types outside the five. The writer
  reads the setting and computes the list at the start of a run and hands it to the run's `GuideCapture` (`sensitiveTypes`);
  before that it holds all five default types, so a capture is never unprotected.
- Every screenshot and GIF frame is checked with `sensitiveBoxesScript` before it is taken. The boxes are padded, clipped and
  stored on the capture record as `hidden`; the values are hidden with a solid blur (`applySolidBlur`): one colour computed
  only from a ring of pixels just outside the box, shifted slightly toward mid grey, so no pixel inside the box influences
  it and the same page always gives the same fill. This is not the mosaic blur of `add_guide_image` regions.
- The same hiding runs when a screenshot is read again for an import or crop (`readMasked`), so derivatives never show raw
  values.
- If the detection fails (tool error, unreadable answer or an `error` from the script) the capture is refused: no screenshot
  is taken or recorded and the answer says sensitive data couldn't be checked.

## Application-specific rules in the vault
Some sensitive types have no built-in rules because their rules belong to one application, and PowerLoom's repo stays free of
them. Today that is `phi`. The vault holds them in `sensitive-rules.json` at its root, keyed by sensitive type:

```json
{ "phi": { "patterns": [{ "source": "MRN\\d+", "flags": "gi" }], "labels": ["Patient #"],
           "valueSelectors": [".mrn"], "sectionSelectors": ["#chart"], "wholeSelectors": ["canvas"] } }
```
- Every list is optional and defaults to empty, but a section needs at least one rule. A pattern without the `g` flag gets it.
- `patterns` and `labels` join the built-in ones. `valueSelectors` hide the text of what they match (a field's box for an
  input). `sectionSelectors` hide all text inside what they match except headings, labels and text ending with a colon, so the
  section stays recognizable. `wholeSelectors` hide the whole box of what they match.
- The file is needed only when a type without built-in rules is in use; a vault that adds none needs no file. It is read
  through the vault's contained path, so a link can't lead outside the vault.
- Fail closed: if the file is missing, isn't valid JSON or schema, has no section for a type in use, has a section without
  rules or a pattern that isn't a valid regular expression, or the vault folder isn't mounted, the run's `GuideCapture`
  refuses every screenshot and frame, and the reason (naming the file and the type) is in the answer the agent gets. An
  invalid CSS selector is refused the same way when the page is checked.

## Limits and open points
- The selector syntax is Playwright's (`internal:role`, `internal:label`, `internal:text`); a Playwright MCP that refuses
  it fails the step, so the gate blocks rather than ships.
- Captions and highlights are drawn by the page (an injected overlay); a page with a strict content security policy for
  inline styles may refuse them, and the step then fails.
- Sign-in covers one form. A second page, 2FA or a tenant picker isn't supported, and a sign-in on another origin needs that
  origin in the task's allowed origins.
- The gate can't recognise personal data: an app without a demo dataset can still show real data in a passing render.
- Motion is the cursor's: the page itself is captured at fixed moments (before an action, during typing, after
  settling), not as video.
- Static screenshots outside the scenario keep the existing capture boundary (masks, regions, approval).
