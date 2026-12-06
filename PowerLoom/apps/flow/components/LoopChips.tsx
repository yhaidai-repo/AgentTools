"use client";

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { ViewportPortal, useReactFlow } from "@xyflow/react";
import { chipInputOf, chipKeyRevertsTo } from "@/lib/loopChipInput";
import { LEAST_LOOP_MAX, MOST_LOOP_MAX } from "@/lib/loopChips";
import type { LoopChip as Chip } from "@/models/LoopChip";
import type { LoopChipNote } from "@/models/LoopChipNote";

// The loops of the open pipelines, each with its chip on the call that closes it: the maximum passes through the loop, edited in
// place. The number lives on that call and is saved with the flow as `loops[].max`.
export function LoopChips({ chips }: { chips: readonly Chip[] }) {
  return (
    <ViewportPortal>
      {chips.map((chip) => (chip.note === null ? <LoopChipView key={chip.edgeId} chip={chip} /> : <ReadOnlyLoopChip key={chip.edgeId} chip={chip} note={chip.note} />))}
    </ViewportPortal>
  );
}

// A loop nobody sets a number for: the Coordinator decides it, or its calls break a loop rule. It only says so.
export function ReadOnlyLoopChip({ chip, note }: { chip: Chip; note: LoopChipNote }) {
  return (
    <span className={`chip loop-chip read-only nodrag nopan${chip.dimmed ? " dimmed" : ""}`} style={{ left: chip.x, top: chip.y }} title={note.title ?? undefined}>
      <span aria-hidden="true">↻</span>
      {note.text}
    </span>
  );
}

// A valid number is kept as it is typed; an empty field, 0 or more than 20 is marked and not kept, and the field takes the kept number
// back when it loses focus. Escape gives back the number the edit began with.
export function LoopChipView({ chip }: { chip: Chip }) {
  const { updateEdgeData } = useReactFlow();
  const [text, setText] = useState(String(chip.max));
  const startedWith = useRef(chip.max);

  useEffect(() => setText(String(chip.max)), [chip.max]);

  const change = (event: ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);

    const { max } = chipInputOf(event.target.value);

    if (max !== null) {
      updateEdgeData(chip.edgeId, { loopMax: max });
    }
  };

  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const reverted = chipKeyRevertsTo(event.key, startedWith.current);

    if (reverted !== null) {
      setText(String(reverted));
      updateEdgeData(chip.edgeId, { loopMax: reverted });
      event.currentTarget.blur();
    }
  };

  return (
    <LoopChipBox
      chip={chip}
      text={text}
      onChange={change}
      onFocus={() => (startedWith.current = chip.max)}
      onKeyDown={keyDown}
      onBlur={() => setText(String(chip.max))}
    />
  );
}

interface LoopChipBoxProps {
  chip: Chip;
  text: string;
  onChange(event: ChangeEvent<HTMLInputElement>): void;
  onFocus(): void;
  onKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
  onBlur(): void;
}

export function LoopChipBox({ chip, text, onChange, onFocus, onKeyDown, onBlur }: LoopChipBoxProps) {
  const { invalid } = chipInputOf(text);
  const label = chip.cards.length > 0 ? `Maximum passes through the loop ${chip.cards.join(" → ")}` : "Maximum passes through the loop";

  return (
    <label className={`chip loop-chip nodrag nopan${invalid ? " invalid" : ""}${chip.dimmed ? " dimmed" : ""}`} style={{ left: chip.x, top: chip.y }} title="Max passes">
      <span aria-hidden="true">↻</span>
      <input
        type="number"
        min={LEAST_LOOP_MAX}
        max={MOST_LOOP_MAX}
        step={1}
        value={text}
        onChange={onChange}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        aria-label={label}
        aria-invalid={invalid}
      />
    </label>
  );
}
