import type { WorkHours } from "./WorkHours";

/** Work hours as the config table holds them: `chosen` is true on hours the user saved, absent on hours saved before the flag existed. */
export type StoredWorkHours = Partial<WorkHours> & { chosen?: boolean };
