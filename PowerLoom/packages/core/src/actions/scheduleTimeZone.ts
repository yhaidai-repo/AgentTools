import { z } from "zod";

// The IANA zone a task schedule's cron is read in; PowerLoom checks the name. Left out, a new schedule is read in the zone of the PC PowerLoom runs on and a saved one keeps its own.
export const scheduleTimeZone = z.string().trim().min(1).nullable().default(null).describe("The IANA time zone the cron is read in, e.g. Europe/Kyiv; left out, a new schedule is read in the PC's zone and a saved one keeps its own zone. Ask the user for it (their own zone) rather than guess");
