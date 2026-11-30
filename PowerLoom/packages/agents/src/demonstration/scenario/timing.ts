// Every timing, size and limit of a rendered demonstration (docs/demonstration-rendering.md), in one place so two
// renders of the same scenario look the same. GIF delays are stored in 10 ms units: keep frame times multiples of 10.

/** The browser viewport every render uses, in CSS pixels; screenshots must come back this size. */
export const VIEWPORT = { width: 1280, height: 800 };
export const COLOR_SCHEME = "light";
/** The GIF's width; the viewport is scaled down to it once per screenshot. */
export const GIF_WIDTH = 960;

/** One animation frame (cursor motion, pulse); browsers slow anything under 20 ms down. */
export const FRAME_MS = 40;
/** The cursor's travel from where it was to the next target, eased in and out. */
export const CURSOR_MOVE_MS = 600;
/** The click pulse: an expanding, fading ring drawn after the cursor arrives. */
export const CLICK_PULSE_MS = 240;
/** Typing speed, and how many screenshots a typed text is shown in at most. */
export const TYPE_CHAR_MS = 60;
export const TYPE_MAX_FRAMES = 8;

/** The first view, before anything moves. */
export const OPENING_HOLD_MS = 1200;
/** The view before each step, so the result of the previous one can be read. */
export const STEP_HOLD_MS = 900;
/** A highlight or caption-only step holds its view this long. */
export const HIGHLIGHT_HOLD_MS = 1400;
export const CAPTION_HOLD_MS = 1800;
/** The final state, the frame the reader is left with before the loop restarts. */
export const FINAL_HOLD_MS = 2600;

/** After an action, before the next screenshot: page transitions and saves settle. */
export const SETTLE_MS = 800;
/** A wait step waits at most this long for its text. */
export const WAIT_TIMEOUT_S = 10;

/** Where the cursor starts: the middle of the viewport. */
export const CURSOR_START = { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 };

/** A scenario's steps. A click step plans 22 frames and 1.74 s, a typing step up to 30 frames, a highlight 17 frames and 2.9 s. */
export const MAX_STEPS = 20;
export const MAX_SIGN_IN_FIELDS = 3;
/** 20 steps that all type: 20 x 30 frames plus the closing hold, rounded up. Typical 20 steps plan about 440 frames. */
export const MAX_FRAMES = 700;
/** 20 typical steps (clicks, a few typed texts, two highlights, a caption) plan about 46 s; 75 s is 45 s scaled to 20 steps. */
export const MAX_DURATION_MS = 75_000;
/** The writer's limit for one saved GIF (DemonstrationWriter MAX_BYTES, docs/demonstrations.md). Frames after the first hold only changed pixels, so 700 frames stay far below it. */
export const MAX_GIF_BYTES = 8 * 1024 * 1024;
export const MAX_CAPTION = 80;
export const MAX_TYPED = 120;
