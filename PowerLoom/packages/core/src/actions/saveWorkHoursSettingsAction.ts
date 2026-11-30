import { z } from "zod";
import type { Action } from "../models/Action";
import type { WorkHours } from "../models/WorkHours";
import { vaultInput } from "./inputs";

const timeInput = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "a time like 09:00");

// Configuration → Data → Work hours. PowerLoom saves them (the same call as its settings API), marks them as the user's choice so the
// zone stays as saved, UTC included, and refuses a time zone it doesn't know, a day that doesn't start before it ends and a vault it doesn't know.
export const saveWorkHoursSettingsAction: Action<{ vault: string } & WorkHours, WorkHours> = {
  name: "workHours.saveSettings",
  description: "Set the vault's work hours: the time zone, the working days and the start and end of the working day, inside which the user's own stages of a task are planned (Monday to Friday, 09:00–17:00 in the zone of the PC PowerLoom runs on unless set). All four replace the saved ones. Read the saved hours with settings_get first (workHours), ask the user for what they didn't give, show the result and save after their yes.",
  input: z.object({
    vault: vaultInput,
    timeZone: z.string().trim().min(1).describe("IANA time zone id, e.g. Europe/Kyiv"),
    days: z.array(z.number().int().min(1).max(7)).min(1, "at least one working day").describe("Working days as ISO weekdays: 1 is Monday, 7 is Sunday"),
    start: timeInput.describe("When the working day starts, HH:mm in the time zone"),
    end: timeInput.describe("When the working day ends, HH:mm in the time zone, later than the start"),
  }),
  async run(context, input) {
    const { vault, ...hours } = input;

    return context.powerloom.saveWorkHours(vault, hours);
  },
};
