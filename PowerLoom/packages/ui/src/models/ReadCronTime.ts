import type { CronTimeReading } from "./CronTimeReading";

export type ReadCronTime = (hour: number, minute: number) => CronTimeReading;
