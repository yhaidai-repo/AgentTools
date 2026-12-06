import assert from "node:assert/strict";
import { it } from "node:test";
import { MAX_BUFFERED_MINUTES, MinuteAccumulator } from "./MinuteAccumulator";

const START = Date.UTC(2030, 0, 1, 12, 0, 0);
const NOTHING = { memoryBytes: null, cpuMs: null, inProgress: null };
const MEMORY_ONLY = { memoryBytes: 100, cpuMs: null, inProgress: null };

function clockAt(at: number): { now: () => number; advanceMinutes: (minutes: number) => void } {
  let current = at;

  return { now: () => current, advanceMinutes: (minutes) => { current += minutes * 60_000; } };
}

it("keeps absolute totals, so a minute resent after an older acknowledgement keeps its newer requests", () => {
  const clock = clockAt(START + 5_000);
  const accumulator = new MinuteAccumulator(clock.now);

  accumulator.record(2);
  accumulator.record(4);
  const before = accumulator.snapshot({ memoryBytes: 100, cpuMs: 50, inProgress: null });
  accumulator.record(6);
  accumulator.acknowledge(before);
  const [after] = accumulator.snapshot({ memoryBytes: 80, cpuMs: 25, inProgress: null });

  assert.equal(after.minute, "2030-01-01T12:00:00.000Z");
  assert.equal(after.requests, 3);
  assert.equal(after.durationMs, 12);
  assert.equal(after.workingSetBytes, 100);
  assert.equal(after.cpuMs, 75);
  assert.equal(after.instanceId, before[0].instanceId);
});

it("drops an acknowledged minute once it is over and resends an unacknowledged one", () => {
  const clock = clockAt(START);
  const accumulator = new MinuteAccumulator(clock.now);

  accumulator.record(10);
  const [first] = accumulator.snapshot(MEMORY_ONLY);
  clock.advanceMinutes(1);
  const retry = accumulator.snapshot(MEMORY_ONLY);

  assert.deepEqual(retry.map((sample) => sample.minute), [first.minute, "2030-01-01T12:01:00.000Z"]);

  accumulator.acknowledge(retry);
  clock.advanceMinutes(1);
  const current = accumulator.snapshot(MEMORY_ONLY);

  assert.deepEqual(current.map((sample) => sample.minute), ["2030-01-01T12:02:00.000Z"]);
  assert.equal(current[0].requests, 0);
});

it("keeps at most a day of unsent minutes, the most PowerLoom takes in one post", () => {
  const clock = clockAt(START);
  const accumulator = new MinuteAccumulator(clock.now);

  for (let minute = 0; minute < 1500; minute += 1) {
    accumulator.record(1);
    clock.advanceMinutes(1);
  }

  assert.equal(accumulator.snapshot(MEMORY_ONLY).length, MAX_BUFFERED_MINUTES);
});

it("takes the highest calls in progress of the minute and ignores impossible durations", () => {
  const accumulator = new MinuteAccumulator(clockAt(START).now);

  accumulator.noteInProgress(3);
  accumulator.noteInProgress(1);
  accumulator.record(Number.NaN);
  accumulator.record(-1);
  const [sample] = accumulator.snapshot({ memoryBytes: null, cpuMs: null, inProgress: 2 });

  assert.equal(sample.inProgress, 3);
  assert.equal(sample.requests, 0);
  assert.equal(sample.workingSetBytes, null);
});

it("adds no minute for an empty reading with no requests", () => {
  const accumulator = new MinuteAccumulator(clockAt(START).now);

  assert.deepEqual(accumulator.snapshot(NOTHING), []);
});
