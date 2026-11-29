"use client";

import React from "react";
import type { TimeZoneChoice } from "../models/TimeZoneChoice";

interface TimeZoneSelectProps {
  value: string;
  choices: readonly TimeZoneChoice[];
  onChange(zone: string): void;
  /** Posted with a form when set. */
  name?: string;
  disabled?: boolean;
  required?: boolean;
}

// A select of every IANA zone with its UTC offset (timeZoneChoices lists them): the one zone picker of the work hours and of a flow's schedule.
export function TimeZoneSelect({ value, choices, onChange, name, disabled = false, required = false }: TimeZoneSelectProps) {
  return (
    <select name={name} value={value} disabled={disabled} required={required} onChange={(event) => onChange(event.target.value)}>
      {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  );
}
